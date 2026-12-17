const { expire } = require("./runs");
module.exports = async function state(sql, user) {
  await expire(sql, user);
  const teacher = user.role === "teacher";
  const [profile] = await sql(
    "SELECT full_name,institution,about,avatar FROM profiles WHERE user_id=$1",
    user.id,
  );
  const users = teacher
    ? await sql(
        "SELECT id::text,username,role FROM users WHERE role='student' ORDER BY username",
      )
    : [];
  users.push({
    id: String(user.id),
    role: user.role,
    username: user.username,
    ...profile,
    avatar: profile?.avatar
      ? "data:image/jpeg;base64," + profile.avatar.toString("base64")
      : "",
  });
  const groups = await sql(
    `SELECT g.id::text,g.name,array_remove(array_agg(m.student_id::text),NULL) members
 FROM study_groups g LEFT JOIN group_students m ON m.group_id=g.id
 WHERE g.teacher_id=$1 OR m.student_id=$1 GROUP BY g.id ORDER BY g.id`,
    user.id,
  );
  const tests = await sql(
    `SELECT t.id::text,title,topic,published,group_id::text,due_at,duration_minutes,
 (SELECT count(*)::int FROM questions q WHERE q.test_id=t.id) question_count
 FROM tests t WHERE teacher_id=$1 OR (published AND (group_id IS NULL OR group_id=ANY($2::int[])
 OR EXISTS(SELECT 1 FROM attempts WHERE student_id=$1 AND test_id=t.id))) ORDER BY t.id DESC`,
    user.id,
    groups.map((g) => g.id),
  );
  const ids = tests.map((t) => t.id);
  const runs = await sql(
    `SELECT a.id::text,a.test_id::text test,a.student_id::text student,t.title,score,total,submitted_at,
 coalesce(jsonb_object_agg(s.question_id,s.option_id::text) FILTER(WHERE s.option_id IS NOT NULL),'{}') answers
 FROM attempts a JOIN tests t ON t.id=a.test_id LEFT JOIN student_answers s ON s.attempt_id=a.id
 WHERE t.teacher_id=$1 OR a.student_id=$1 GROUP BY a.id,t.title ORDER BY a.id DESC`,
    user.id,
  );
  const active = await sql(
    `SELECT r.test_id::text test,r.student_id::text student,r.answers,r.expires_at FROM test_runs r
 WHERE student_id=$1 AND NOT EXISTS(SELECT 1 FROM attempts a WHERE a.test_id=r.test_id AND a.student_id=r.student_id)`,
    user.id,
  );
  const readable = teacher ? ids : [...runs, ...active].map((r) => r.test);
  const questions = await sql(
    `SELECT q.id::text,q.test_id::text,q.prompt,
 json_agg(json_build_object('id',o.id::text,'label',o.label,'correct',o.correct) ORDER BY o.id) options
 FROM questions q JOIN answer_options o ON o.question_id=q.id WHERE q.test_id=ANY($1::int[]) GROUP BY q.id ORDER BY q.id`,
    readable,
  );
  for (const t of tests) {
    t.questions = questions.filter((q) => q.test_id === t.id);
    if (!teacher && !runs.some((r) => r.test === t.id)) {
      const run = active.find((r) => r.test === t.id);
      const current =
        run && t.questions.find((q) => !Object.hasOwn(run.answers, q.id));
      t.questions = current ? [current] : [];
      if (current) for (const option of current.options) delete option.correct;
    }
  }
  for (const r of active) {
    r.end = r.expires_at?.getTime() || null;
    for (const k in r.answers) r.answers[k] = String(r.answers[k]);
    runs.push(r);
  }
  return { users, tests, groups, runs, userId: String(user.id) };
};
