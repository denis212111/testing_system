function check(ok, message = "Действие недоступно") {
  if (!ok) throw Object.assign(Error(message), { status: 400 });
}
async function complete(sql, run, answers) {
  const ids = [run.student_id, run.test_id];
  const [attempt] = await sql(
    `INSERT INTO attempts(student_id,test_id,score,total,submitted_at)
 SELECT $1,$2,count(*) FILTER(WHERE o.correct),count(*),least(now(),$4::timestamptz)
 FROM questions q LEFT JOIN answer_options o ON o.question_id=q.id AND o.id=($3::jsonb->>q.id::text)::int
 WHERE q.test_id=$2 RETURNING id`,
    ...ids,
    answers,
    run.expires_at,
  );
  await sql(
    `INSERT INTO student_answers(attempt_id,test_id,question_id,option_id)
 SELECT $1,$2,id,($3::jsonb->>id::text)::int FROM questions WHERE test_id=$2`,
    attempt.id,
    run.test_id,
    answers,
  );
  await sql(
    "UPDATE test_runs SET expires_at=NULL,answers='{}' WHERE student_id=$1 AND test_id=$2",
    ...ids,
  );
  return { attempt_id: attempt.id };
}
async function expire(sql, user) {
  const runs = await sql(
    `SELECT r.* FROM test_runs r JOIN tests t ON t.id=r.test_id
 WHERE r.expires_at<=now() AND (r.student_id=$1 OR t.teacher_id=$1)
 ORDER BY r.student_id,r.test_id FOR UPDATE OF r`,
    user.id,
  );
  for (const r of runs) await complete(sql, r, r.answers);
}
async function studentAction(sql, user, action, f) {
  const ids = [user.id, f.test_id];
  const [test] = await sql(
    `SELECT t.id FROM tests t WHERE t.id=$2 AND published AND
 (group_id IS NULL OR EXISTS(SELECT 1 FROM group_students m WHERE m.group_id=t.group_id AND student_id=$1))`,
    ...ids,
  );
  check(test);
  if (action === "start")
    await sql(
      `INSERT INTO test_runs(student_id,test_id,expires_at)
 SELECT $1,id,least(due_at,now()+duration_minutes*interval '1 minute') FROM tests
 WHERE id=$2 AND (due_at IS NULL OR due_at>now()) ON CONFLICT DO NOTHING`,
      ...ids,
    );
  const [run] = await sql(
    "SELECT *,expires_at<=now() expired FROM test_runs WHERE student_id=$1 AND test_id=$2 FOR UPDATE",
    ...ids,
  );
  check(run, "Тест недоступен или срок сдачи прошёл");
  const [done] = await sql(
    "SELECT id FROM attempts WHERE student_id=$1 AND test_id=$2",
    ...ids,
  );
  if (done) return { attempt_id: done.id };
  if (run.expired) return complete(sql, run, run.answers);
  if (action === "start") return {};

  check(action === "answer");
  const answers = { ...run.answers };
  const remaining = await sql(
    `SELECT id FROM questions WHERE test_id=$1 AND NOT ($2::jsonb ? id::text) ORDER BY id LIMIT 2`,
    test.id,
    answers,
  );
  // Старые попытки могли содержать все ответы до нажатия «Отправить».
  if (!remaining.length) return complete(sql, run, answers);
  const current = remaining[0].id;
  check(
    String(current) === f.question_id,
    "Вопрос уже изменился. Обновите страницу.",
  );
  check(
    typeof f.option_id === "string" && /^\d+$/.test(f.option_id),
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
module.exports = { studentAction, expire, check };
