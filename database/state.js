const notifications = require("./notifications");
const { expire, activeRun } = require("./runs");
module.exports = async function state(sql, user, query = {}) {
  await expire(sql, user);
  const teacher = user.role === "teacher";
  const [profile] = await sql(
    "SELECT full_name,institution,about,avatar FROM profiles WHERE user_id=$1",
    user.id,
  );
  const users = teacher
    ? await sql(
        "SELECT id::text,username,role,p.full_name FROM users LEFT JOIN profiles p ON p.user_id=users.id WHERE role='student' ORDER BY username",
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
  const [organization] = await sql("SELECT name,logo FROM organization");
  if (user.role === "admin")
    return {
      organization,
      users,
      userId: String(user.id),
      groups: [],
      tests: [],
      runs: [],
      notifications: [],
      admin: await require("./admin").adminState(sql),
    };
  const groups = await sql(
    `SELECT g.id::text,g.name,CASE WHEN g.teacher_id=$1 THEN g.invite_code END invite_code,array_remove(array_agg(m.student_id::text),NULL) members
 FROM study_groups g LEFT JOIN group_students m ON m.group_id=g.id
 WHERE g.teacher_id=$1 OR m.student_id=$1 GROUP BY g.id ORDER BY g.id`,
    user.id,
  );
  const tests = await sql(
    `SELECT t.id::text,title,topic,CASE WHEN $3 THEN NULL ELSE folder END folder,published,group_id::text,due_at,duration_minutes,archived,shuffle,max_attempts,published_at,
 (group_id IS NULL OR group_id=ANY($2::int[])) assigned,
 EXISTS (SELECT FROM favorites f WHERE f.test_id=t.id AND f.student_id=$1) favorite,
 (due_at<=now()) overdue,
 (SELECT count(*)::int FROM questions q WHERE q.test_id=t.id) question_count
 FROM tests t WHERE teacher_id=$1 OR ($3 AND published AND ((NOT archived AND (group_id IS NULL OR group_id=ANY($2::int[])))
 OR EXISTS(SELECT FROM test_runs r WHERE r.student_id=$1 AND r.test_id=t.id AND ${activeRun})
 OR EXISTS(SELECT 1 FROM attempts WHERE student_id=$1 AND test_id=t.id))) ORDER BY t.id DESC`,
    user.id,
    groups.map((g) => g.id),
    !teacher,
  );

  const runs = await sql(
    `SELECT a.id::text,a.test_id::text test,a.student_id::text student,t.title,score,total,a.feedback,a.feedback_at,submitted_at,a.attempt_no,a.question_order,
 coalesce(jsonb_object_agg(s.question_id,s.option_id::text) FILTER(WHERE s.option_id IS NOT NULL),'{}') answers
 FROM attempts a JOIN tests t ON t.id=a.test_id LEFT JOIN student_answers s ON s.attempt_id=a.id
 WHERE t.teacher_id=$1 OR a.student_id=$1 GROUP BY a.id,t.title ORDER BY a.id DESC`,
    user.id,
  );
  const active = await sql(
    `SELECT r.test_id::text test,r.student_id::text student,r.answers,r.expires_at,r.attempt_no,r.question_order FROM test_runs r
 WHERE student_id=$1 AND ${activeRun}`,
    user.id,
  );
  for (const t of tests) {
    t.used = teacher ? 0 : runs.filter((a) => a.test === t.id).length;
    t.reviewable = teacher || t.used >= t.max_attempts || !!t.overdue;
  }
  const readable = tests
    .filter(
      (t) =>
        teacher ||
        (t.used && t.reviewable) ||
        active.some((a) => a.test === t.id),
    )
    .map((t) => t.id);
  const questions = await sql(
    `SELECT q.id::text,q.test_id::text,q.prompt,
 json_agg(json_build_object('id',o.id::text,'label',o.label,'correct',o.correct) ORDER BY o.id) options
 FROM questions q JOIN answer_options o ON o.question_id=q.id WHERE q.test_id=ANY($1::int[]) GROUP BY q.id ORDER BY q.id`,
    readable,
  );
  for (const t of tests) {
    t.questions = questions.filter((q) => q.test_id === t.id);
    if (!teacher && (!t.reviewable || !t.used)) {
      const run = active.find((r) => r.test === t.id);
      if (run?.question_order) {
        const position = new Map(
          run.question_order.map((id, i) => [String(id), i]),
        );
        t.questions.sort((a, b) => position.get(a.id) - position.get(b.id));
      }
      const current =
        run && t.questions.find((q) => !Object.hasOwn(run.answers, q.id));
      t.questions = current ? [current] : [];
      if (current) for (const option of current.options) delete option.correct;
    }
  }
  for (const r of active) {
    r.end = r.expires_at?.getTime() || null;
    for (const k in r.answers) r.answers[k] = String(r.answers[k]);
    delete r.question_order;
    runs.unshift(r);
  }
  const bank = teacher
    ? await sql(
        "SELECT id::text,prompt,labels,correct FROM question_bank WHERE teacher_id=$1 ORDER BY id DESC",
        user.id,
      )
    : [];
  const drafts = teacher
    ? await sql(
        "SELECT slot,payload FROM editor_drafts WHERE teacher_id=$1",
        user.id,
      )
    : [];
  const versions =
    teacher &&
    query.page === "edit_test" &&
    tests.some((t) => t.id === query.test_id)
      ? await sql(
          `SELECT id,action,created_at,snapshot->>'title' title,jsonb_array_length(snapshot->'questions') count,
      CASE WHEN id::text=$2 THEN snapshot END detail FROM test_versions WHERE test_id=$1 ORDER BY id DESC`,
          query.test_id,
          query.version || "",
        )
      : [];
  return {
    organization,
    versions,
    users,
    tests,
    groups,
    runs,
    bank,
    drafts: Object.fromEntries(drafts.map((d) => [d.slot, d.payload])),
    notifications: await notifications(sql, user),
    userId: String(user.id),
  };
};
