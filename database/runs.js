const G = require("../static/js/grading");
const {
  loadQuestions,
  ordered,
  shuffled,
  validateResponse,
  publicQuestion,
  check,
  variant,
} = require("./assessment");
// Ранее завершённые попытки оставляли пустую строку в test_runs.
const activeRun = `NOT EXISTS (SELECT 1 FROM attempts done
  WHERE done.student_id=r.student_id AND done.test_id=r.test_id AND done.attempt_no=r.attempt_no)`;

async function complete(sql, run, answers) {
  const ids = [run.student_id, run.test_id];
  const questions = ordered(
    await loadQuestions(sql, [run.test_id]),
    run.question_order,
  );
  let score = 0,
    total = 0,
    pending = false;
  const details = questions.map((q) => {
    let value = answers[q.id] ?? null;
    const points = G.points(q);
    total += points;
    if (G.kind(q) === "single" && value != null) value = String(value);
    const manual = G.kind(q) === "essay" && value != null;
    const awarded = manual ? null : G.correct(q, value) ? points : 0;
    pending ||= manual;
    score += awarded ?? 0;
    return {
      question_id: +q.id,
      option_id: G.kind(q) === "single" ? value : null,
      response: value,
      awarded,
    };
  });
  const [attempt] = await sql(
    `INSERT INTO attempts(student_id,test_id,score,total,submitted_at,attempt_no,question_order,pending)
    VALUES($1,$2,$3,$4,least(now(),$5::timestamptz),$6,$7,$8) RETURNING id`,
    ...ids,
    score,
    total,
    run.expires_at,
    run.attempt_no,
    run.question_order,
    pending,
  );
  await sql(
    `INSERT INTO student_answers(attempt_id,test_id,question_id,option_id,response,awarded)
    SELECT $1,$2,question_id,option_id,response,awarded FROM jsonb_to_recordset($3)
    AS s(question_id int,option_id int,response jsonb,awarded int)`,
    attempt.id,
    run.test_id,
    JSON.stringify(details),
  );
  await sql("DELETE FROM test_runs WHERE student_id=$1 AND test_id=$2", ...ids);
  await sql(
    "INSERT INTO audit_events(actor,action,target) VALUES($1,'submit',$2)",
    run.student_id,
    attempt.id,
  );
  return { attempt_id: attempt.id };
}
async function expire(sql, user) {
  const runs = await sql(
    `SELECT r.* FROM test_runs r JOIN tests t ON t.id=r.test_id
 WHERE r.expires_at<=now() AND (r.student_id=$1 OR t.teacher_id=$1) AND ${activeRun}
 ORDER BY r.student_id,r.test_id FOR UPDATE OF r`,
    user.id,
  );
  for (const r of runs) await complete(sql, r, r.answers);
}
async function studentAction(sql, user, action, f) {
  if (action === "join") {
    const [group] = await sql(
      "SELECT id,name FROM study_groups WHERE invite_code=$1 FOR UPDATE",
      String(f.code || "")
        .trim()
        .toUpperCase(),
    );
    check(group, "Код не найден. Уточните его у преподавателя.");
    await sql(
      "INSERT INTO group_students(group_id,student_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
      group.id,
      user.id,
    );
    return { group: group.name };
  }
  const ids = [user.id, f.test_id];
  check(
    [
      "favorite",
      "start",
      "answer",
      "advance",
      "save_progress",
      "submit",
    ].includes(action),
  );
  // Одновременные отправки из вкладок одного пользователя обрабатываются по очереди.
  await sql("SELECT id FROM users WHERE id=$1 FOR UPDATE", user.id);
  const [test] = await sql(
    `SELECT t.*,coalesce(e.until_at,t.due_at) deadline,coalesce(e.until_at,t.due_at)<=now() overdue,
    (group_id IS NULL OR EXISTS(SELECT FROM test_groups g JOIN group_students m USING(group_id) WHERE g.test_id=t.id AND m.student_id=$1)) assigned
    FROM tests t LEFT JOIN extensions e ON e.test_id=t.id AND e.student_id=$1 WHERE t.id=$2 AND published AND (opens_at IS NULL OR opens_at<=now()) FOR SHARE OF t`,
    ...ids,
  );
  check(test);
  const [run] = await sql(
    `SELECT r.*,expires_at<=now() expired FROM test_runs r
    WHERE student_id=$1 AND test_id=$2 AND ${activeRun} FOR UPDATE`,
    ...ids,
  );
  if (action === "favorite") {
    check(test.assigned && !test.archived);
    if (f.enabled === true)
      await sql(
        "INSERT INTO favorites(student_id,test_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        ...ids,
      );
    else
      await sql(
        "DELETE FROM favorites WHERE student_id=$1 AND test_id=$2",
        ...ids,
      );
    return;
  }
  if (run?.expired) return complete(sql, run, run.answers);
  if (action === "start") {
    if (run) return {};
    const [{ count }] = await sql(
      "SELECT count(*)::int count FROM attempts WHERE student_id=$1 AND test_id=$2",
      ...ids,
    );

    check(test.assigned && !test.archived && !test.overdue, "Тест закрыт");
    check(count < test.max_attempts, "Попытки закончились");
    check(
      Number(f.attempt_no || 1) === count + 1,
      "Обновите страницу для новой попытки",
    );
    await sql(
      `INSERT INTO test_runs(student_id,test_id,expires_at,attempt_no,question_order)
      SELECT $1,id,least($4::timestamptz,now()+duration_minutes*interval '1 minute'),$3,$5::int[]
      FROM tests t WHERE id=$2 ON CONFLICT(student_id,test_id) DO UPDATE
      SET answers='{}',flags='{}',revision=0,expires_at=excluded.expires_at,attempt_no=excluded.attempt_no,question_order=excluded.question_order
      WHERE test_runs.attempt_no < excluded.attempt_no`,
      ...ids,
      count + 1,
      test.deadline,
      variant(
        await sql(
          "SELECT id,spec FROM questions WHERE test_id=$1 ORDER BY id",
          test.id,
        ),
        test.rules,
        test.shuffle,
      ),
    );
    return {};
  }
  check(
    run && run.attempt_no === Number(f.attempt_no || 1),
    "Попытка изменилась. Обновите страницу.",
  );
  const saving = action === "save_progress";
  if (saving)
    check(
      typeof f.question_id === "string" &&
        (!run.question_order || run.question_order.includes(+f.question_id)),
    );
  const questions =
    action === "submit"
      ? []
      : await loadQuestions(sql, [test.id], saving ? f.question_id : null);
  const selected = saving ? questions : ordered(questions, run.question_order);
  const answers = { ...run.answers };
  const remaining = selected.filter((q) => !Object.hasOwn(answers, q.id));
  const adaptive = test.rules.adaptive;
  if (action === "answer" || action === "advance") {
    // Совместимость с открытыми вкладками старого пошагового теста.
    check(action === "advance" ? adaptive : !adaptive);
    if (!remaining.length) return complete(sql, run, answers);
    const q = remaining[0];
    check(q.id === f.question_id, "Вопрос уже изменился. Обновите страницу.");
    const value = action === "answer" ? f.option_id : f.value;
    validateResponse(q, value);
    answers[q.id] = value;
    if (remaining.length === 1) return complete(sql, run, answers);
    let next = remaining[1];
    if (adaptive) {
      const pool = shuffled(questions).filter(
        (item) => !Object.hasOwn(answers, item.id),
      );
      next = G.next(pool, q, G.correct(q, value));
      const position = selected.length - remaining.length + 1;
      const i = run.question_order.indexOf(+next.id);
      if (i >= 0) run.question_order[i] = run.question_order[position];
      run.question_order[position] = +next.id;
    }
    await sql(
      "UPDATE test_runs SET answers=$3,question_order=$4,revision=revision+1 WHERE student_id=$1 AND test_id=$2",
      ...ids,
      answers,
      run.question_order,
    );
    return adaptive ? { question: publicQuestion(next) } : {};
  }
  check(!adaptive);
  // Ответ сервера мог потеряться уже после записи изменения.
  if (
    saving &&
    f.revision === run.revision - 1 &&
    selected[0]?.id === f.question_id &&
    run.flags.includes(+f.question_id) === f.flag &&
    JSON.stringify(answers[f.question_id] ?? null) === JSON.stringify(f.value)
  )
    return { revision: run.revision };
  check(
    f.revision === run.revision,
    "Ответы изменились в другой вкладке. Обновите страницу.",
  );
  if (action === "submit") return complete(sql, run, answers);
  const q = selected.find((item) => item.id === f.question_id);
  check(q && typeof f.flag === "boolean");
  const flags = new Set(run.flags);
  if (f.flag) flags.add(+q.id);
  else flags.delete(+q.id);
  if (f.value === null) delete answers[q.id];
  else {
    validateResponse(q, f.value, true);
    answers[q.id] = f.value;
  }
  await sql(
    "UPDATE test_runs SET answers=$3,flags=$4,revision=revision+1 WHERE student_id=$1 AND test_id=$2",
    ...ids,
    answers,
    [...flags],
  );
  return { revision: run.revision + 1 };
}
module.exports = { studentAction, expire, check, activeRun };
