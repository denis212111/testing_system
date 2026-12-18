const { check } = require("./assessment");
async function settings(sql, test, f) {
  const groups = f.group_ids ?? (f.group_id ? [f.group_id] : []);
  check(Array.isArray(groups) && groups.every((id) => /^\d{1,9}$/.test(id)));
  const owned = await sql(
    "SELECT id FROM study_groups WHERE teacher_id=$1 AND id=ANY($2::int[])",
    test.teacher_id,
    groups,
  );
  check(owned.length === groups.length, "Проверьте группы");
  const start = f.opens_at ? Date.parse(f.opens_at) : Date.now();
  check(
    start >= Date.now() - 1000 && (!f.due_at || Date.parse(f.due_at) > start),
    "Начало должно быть в будущем, срок сдачи — позже начала",
  );
  check(
    /^(?:[1-9]|10)$/.test(f.max_attempts ?? 1),
    "Выберите от 1 до 10 попыток",
  );
  check(
    !f.duration_minutes ||
      (Number.isInteger(+f.duration_minutes) &&
        +f.duration_minutes >= 1 &&
        +f.duration_minutes <= 180),
    "Лимит от 1 до 180 минут",
  );
  const scale = f.scale ?? [60, 75, 90];
  check(
    Array.isArray(scale) &&
      scale.length === 3 &&
      scale.every(
        (v, i) => Number.isInteger(v) && v > (scale[i - 1] ?? 0) && v <= 100,
      ),
    "Пороги оценок должны возрастать от 1 до 100%",
  );
  const rules = {
    scale,
    adaptive: !!f.adaptive,
    sample: Number(f.sample || 0),
  };
  check(
    Number.isInteger(rules.sample) && rules.sample >= 0 && rules.sample <= 1000,
    "Выберите до 1000 вопросов",
  );
  await sql(
    `UPDATE tests SET group_id=$2,due_at=$3,duration_minutes=$4,max_attempts=$5,shuffle=$6,rules=$7,opens_at=$8 WHERE id=$1`,
    test.id,
    groups[0] || null,
    f.due_at || null,
    f.duration_minutes || null,
    f.max_attempts ?? 1,
    !!f.shuffle,
    rules,
    f.opens_at || null,
  );
  await sql("DELETE FROM test_groups WHERE test_id=$1", test.id);
  await sql(
    "INSERT INTO test_groups SELECT $1,unnest($2::int[])",
    test.id,
    groups,
  );
}

async function extend(sql, test, f) {
  check(
    test.published &&
      !test.archived &&
      test.due_at &&
      Date.parse(f.until_at) > Math.max(Date.now(), test.due_at.getTime()),
    "Выберите дату позже срока сдачи",
  );
  check(
    (
      await sql(
        `SELECT id FROM users WHERE id=$1 AND role='student' AND NOT disabled
    AND ($2::int IS NULL OR EXISTS(SELECT FROM group_students m JOIN test_groups g USING(group_id) WHERE g.test_id=$3 AND m.student_id=$1))`,
        f.member_id,
        test.group_id,
        test.id,
      )
    ).length,
  );
  // Уже открытый разбор нельзя отозвать. Таймер начатой попытки не продлевается.
  check(
    !(
      await sql(
        `SELECT FROM attempts WHERE student_id=$1 AND test_id=$2 AND
    coalesce((SELECT until_at FROM extensions WHERE student_id=$1 AND test_id=$2),$3::timestamptz)<=now()`,
        f.member_id,
        test.id,
        test.due_at,
      )
    ).length,
    "После открытия разбора продлить срок нельзя",
  );
  check(
    (
      await sql(
        `INSERT INTO extensions(test_id,student_id,until_at) VALUES($1,$2,$3)
    ON CONFLICT(test_id,student_id) DO UPDATE SET until_at=excluded.until_at WHERE extensions.until_at<excluded.until_at RETURNING test_id`,
        test.id,
        f.member_id,
        f.until_at,
      )
    ).length,
    "Уже назначен более поздний срок",
  );
}

async function assess(sql, user, f) {
  const [row] = await sql(
    `SELECT a.id,q.spec,s.response FROM attempts a JOIN tests t ON t.id=a.test_id
    JOIN student_answers s ON s.attempt_id=a.id JOIN questions q ON q.id=s.question_id
    WHERE a.id=$1 AND t.teacher_id=$2 AND q.id=$3 FOR UPDATE OF a`,
    f.attempt_id,
    user.id,
    f.question_id,
  );
  check(row && typeof f.note === "string" && f.note.length <= 1000);
  const manual = row.spec.kind === "essay" && row.response != null;
  if (manual)
    check(
      /^\d+$/.test(f.awarded) && +f.awarded <= row.spec.points,
      "Проверьте баллы",
    );
  await sql(
    `UPDATE student_answers SET note=$3,awarded=coalesce($4,awarded)
    WHERE attempt_id=$1 AND question_id=$2`,
    row.id,
    f.question_id,
    f.note.trim(),
    manual ? +f.awarded : null,
  );
  if (manual)
    await sql(
      `UPDATE attempts SET score=r.score,pending=r.pending FROM
    (SELECT coalesce(sum(awarded),0) score,bool_or(awarded IS NULL) pending FROM student_answers WHERE attempt_id=$1) r WHERE id=$1`,
      row.id,
    );
}
module.exports = { settings, extend, assess };
