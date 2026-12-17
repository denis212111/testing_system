function check(ok, message = "Действие недоступно") {
  if (!ok) throw Object.assign(Error(message), { status: 400 });
}

// Ранее завершённые попытки оставляли пустую строку в test_runs.
const activeRun = `NOT EXISTS (SELECT 1 FROM attempts done
  WHERE done.student_id=r.student_id AND done.test_id=r.test_id AND done.attempt_no=r.attempt_no)`;

async function complete(sql, run, answers) {
  const ids = [run.student_id, run.test_id];
  const [attempt] = await sql(
    `INSERT INTO attempts(student_id,test_id,score,total,submitted_at,attempt_no,question_order)
 SELECT $1,$2,count(*) FILTER(WHERE o.correct),count(*),least(now(),$4::timestamptz),$5,$6
 FROM questions q LEFT JOIN answer_options o ON o.question_id=q.id AND o.id=($3::jsonb->>q.id::text)::int
 WHERE q.test_id=$2 RETURNING id`,
    ...ids,
    answers,
    run.expires_at,
    run.attempt_no,
    run.question_order,
  );
  await sql(
    `INSERT INTO student_answers(attempt_id,test_id,question_id,option_id)
 SELECT $1,$2,id,($3::jsonb->>id::text)::int FROM questions WHERE test_id=$2`,
    attempt.id,
    run.test_id,
    answers,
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
  check(["favorite", "start", "answer"].includes(action));
  // Одновременные отправки из вкладок одного пользователя обрабатываются по очереди.
  await sql("SELECT id FROM users WHERE id=$1 FOR UPDATE", user.id);
  const [test] = await sql(
    `SELECT t.*,due_at<=now() overdue,
    (group_id IS NULL OR EXISTS(SELECT 1 FROM group_students m WHERE m.group_id=t.group_id AND student_id=$1)) assigned
    FROM tests t WHERE t.id=$2 AND published FOR SHARE`,
    ...ids,
  );
  check(test);
  const [run] = await sql(
    `SELECT r.*,expires_at<=now() expired FROM test_runs r
    WHERE student_id=$1 AND test_id=$2 AND ${activeRun} FOR UPDATE`,
    ...ids,
  );
  const [{ count }] = await sql(
    "SELECT count(*)::int count FROM attempts WHERE student_id=$1 AND test_id=$2",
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
    check(test.assigned && !test.archived && !test.overdue, "Тест закрыт");
    check(count < test.max_attempts, "Попытки закончились");
    check(
      Number(f.attempt_no || 1) === count + 1,
      "Обновите страницу для новой попытки",
    );
    await sql(
      `INSERT INTO test_runs(student_id,test_id,expires_at,attempt_no,question_order)
      SELECT $1,id,least(due_at,now()+duration_minutes*interval '1 minute'),$3,
       ARRAY(SELECT q.id FROM questions q WHERE q.test_id=t.id ORDER BY CASE WHEN t.shuffle THEN random() END,q.id)
      FROM tests t WHERE id=$2 ON CONFLICT(student_id,test_id) DO UPDATE
      SET answers='{}',expires_at=excluded.expires_at,attempt_no=excluded.attempt_no,question_order=excluded.question_order
      WHERE test_runs.attempt_no < excluded.attempt_no`,
      ...ids,
      count + 1,
    );
    return {};
  }
  check(
    run && run.attempt_no === Number(f.attempt_no || 1),
    "Попытка изменилась. Обновите страницу.",
  );
  const answers = { ...run.answers };
  const remaining = await sql(
    `SELECT id FROM questions WHERE test_id=$1 AND NOT ($2::jsonb ? id::text)
    ORDER BY array_position($3::int[], id),id LIMIT 2`,
    test.id,
    answers,
    run.question_order,
  );
  if (!remaining.length) return complete(sql, run, answers);
  const current = remaining[0].id;
  check(
    String(current) === f.question_id,
    "Вопрос уже изменился. Обновите страницу.",
  );
  check(
    typeof f.option_id === "string" && /^\d{1,9}$/.test(f.option_id),
    "Выберите ответ",
  );
  const [option] = await sql(
    "SELECT id FROM answer_options WHERE question_id=$1 AND id=$2",
    current,
    f.option_id,
  );
  check(option, "Выберите один из предложенных вариантов");
  answers[current] = option.id;
  if (remaining.length === 1) return complete(sql, run, answers);
  await sql(
    "UPDATE test_runs SET answers=$3 WHERE student_id=$1 AND test_id=$2",
    ...ids,
    answers,
  );
  return {};
}
module.exports = { studentAction, expire, check, activeRun };
