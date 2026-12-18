const { loadQuestions, publicQuestion, ordered } = require("./assessment");
const notifications = require("./notifications");
const { expire, activeRun } = require("./runs");
module.exports = async function state(sql, user, query = null) {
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
  // Обычному каталогу нужны только метаданные, без ключей и истории ответов.
  const full = !query;
  query ||= {};
  const tests = await sql(
    `SELECT t.id::text,title,topic,CASE WHEN $3 THEN NULL ELSE folder END folder,published,t.group_id::text,
    ARRAY(SELECT g.group_id::text FROM test_groups g WHERE g.test_id=t.id AND (NOT $3 OR g.group_id=ANY($2::int[]))) group_ids,
    coalesce(e.until_at,t.due_at) due_at,t.opens_at,t.rules,duration_minutes,archived,shuffle,max_attempts,published_at,
    (t.group_id IS NULL OR EXISTS(SELECT FROM test_groups g WHERE g.test_id=t.id AND g.group_id=ANY($2::int[]))) assigned,
    EXISTS (SELECT FROM favorites f WHERE f.test_id=t.id AND f.student_id=$1) favorite,
    (coalesce(e.until_at,t.due_at)<=now()) overdue,
    (SELECT count(*)::int FROM questions q WHERE q.test_id=t.id) question_count
    FROM tests t LEFT JOIN extensions e ON e.test_id=t.id AND e.student_id=$1
    WHERE teacher_id=$1 OR ($3 AND published AND (opens_at IS NULL OR opens_at<=now()) AND
    ((NOT archived AND (t.group_id IS NULL OR EXISTS(SELECT FROM test_groups g WHERE g.test_id=t.id AND g.group_id=ANY($2::int[]))))
    OR EXISTS(SELECT FROM test_runs r WHERE r.student_id=$1 AND r.test_id=t.id AND ${activeRun})
    OR EXISTS(SELECT FROM attempts WHERE student_id=$1 AND test_id=t.id))) ORDER BY t.id DESC`,
    user.id,
    groups.map((g) => g.id),
    !teacher,
  );
  const reportGroup =
    teacher && ["results", "reports"].includes(query.page)
      ? groups.find((g) => g.id === query.group)
      : null;
  const runs = await sql(
    `SELECT a.id::text,a.test_id::text test,a.student_id::text student,t.title,score,total,
    a.feedback,a.feedback_at,submitted_at,a.attempt_no,a.pending,t.rules->'scale' AS scale,
    CASE WHEN $2 OR a.test_id::text=$3 OR a.id::text=$4 THEN a.question_order END question_order
    FROM attempts a JOIN tests t ON t.id=a.test_id WHERE (t.teacher_id=$1 OR a.student_id=$1)
    AND ($5::int IS NULL OR EXISTS(SELECT FROM group_students m JOIN test_groups g USING(group_id) WHERE m.student_id=a.student_id AND m.group_id=$5 AND g.test_id=t.id))
    ORDER BY a.id DESC`,
    user.id,
    full,
    query.test_id,
    query.attempt_id,
    reportGroup?.id,
  );
  const active = teacher
    ? []
    : await sql(
        `SELECT r.test_id::text test,r.student_id::text student,CASE WHEN $2 OR r.test_id::text=$3 THEN r.answers ELSE '{}' END answers,r.expires_at,r.attempt_no,
      CASE WHEN $2 OR r.test_id::text=$3 THEN r.question_order END question_order,r.flags,r.revision FROM test_runs r
     WHERE student_id=$1 AND ${activeRun}`,
        user.id,
        full,
        query.page === "take_test" ? query.test_id : null,
      );
  const byTest = new Map(tests.map((t) => [t.id, t]));
  const live = new Map(active.map((a) => [a.test, a]));
  const used = new Map();
  for (const a of runs) {
    used.set(a.test, (used.get(a.test) || 0) + 1);
    a.scale ||= [60, 75, 90];
    a.answers = {};
    a.awards = {};
    a.notes = {};
    if (
      !full &&
      !["results", "result", "take_test", "practice"].includes(query.page)
    ) {
      delete a.feedback;
      delete a.feedback_at;
      delete a.question_order;
    }
  }
  const selected = runs.find((a) => a.id === query.attempt_id);
  const focus = teacher
    ? query.test_id
    : query.page === "take_test"
      ? query.test_id
      : selected?.test;
  const readable = [];
  for (const t of tests) {
    t.questions = [];
    t.scale = t.rules.scale || [60, 75, 90];
    t.used = teacher ? 0 : used.get(t.id) || 0;
    t.reviewable = teacher || t.used >= t.max_attempts || !!t.overdue;
    if (!teacher && t.rules.sample) t.question_count = t.rules.sample;
    const show =
      full ||
      (teacher
        ? query.page === "bank" ||
          (["edit_test", "results", "preview"].includes(query.page) &&
            t.id === focus)
        : ["result", "practice", "take_test"].includes(query.page) &&
          t.id === focus);
    if (show && (teacher || live.has(t.id) || (t.used && t.reviewable)))
      readable.push(t.id);
  }
  const details = runs.filter(
    (a) =>
      full ||
      (teacher
        ? query.page === "results" && a.test === focus
        : a.test === focus &&
          (a === selected ||
            (query.page === "take_test" && !live.has(a.test)))),
  );
  if (details.length) {
    const indexed = new Map(details.map((a) => [a.id, a]));
    const rows = await sql(
      `SELECT attempt_id::text,question_id,coalesce(response,to_jsonb(option_id::text)) value,awarded,note
      FROM student_answers WHERE attempt_id=ANY($1::int[])`,
      [...indexed.keys()],
    );
    for (const row of rows) {
      const a = indexed.get(row.attempt_id);
      if (row.value != null) a.answers[row.question_id] = row.value;
      if (!byTest.get(a.test)?.reviewable) continue;
      if (row.awarded != null) a.awards[row.question_id] = row.awarded;
      if (row.note) a.notes[row.question_id] = row.note;
    }
  }
  for (const q of await loadQuestions(sql, readable))
    byTest.get(q.test_id).questions.push(q);
  for (const t of tests) {
    if (teacher) continue;
    const r = live.get(t.id);
    if (r) {
      const list = ordered(t.questions, r.question_order);
      t.questions = (
        t.rules.adaptive || full
          ? list.filter((q) => !Object.hasOwn(r.answers, q.id)).slice(0, 1)
          : list
      ).map(publicQuestion);
    } else if (t.reviewable && t.questions.length) {
      const attempt = details.find((a) => a.test === t.id);
      t.questions = attempt ? ordered(t.questions, attempt.question_order) : [];
    }
  }
  for (const r of active) {
    r.end = r.expires_at?.getTime() || null;
    for (const k in r.answers)
      if (typeof r.answers[k] === "number") r.answers[k] = String(r.answers[k]);
    delete r.question_order;
    if (!full && (query.page !== "take_test" || r.test !== focus)) {
      delete r.answers;
      delete r.flags;
    }
    runs.unshift(r);
  }
  const extensions = teacher
    ? await sql(
        `SELECT e.test_id::text,e.student_id::text,e.until_at FROM extensions e JOIN tests t ON t.id=e.test_id WHERE t.teacher_id=$1 AND ($2::text IS NULL OR t.id::text=$2)`,
        user.id,
        query.page === "edit_test" ? focus : null,
      )
    : [];
  const knowledge =
    !teacher && query.page === "knowledge"
      ? await sql(
          `SELECT coalesce(q.spec->>'skill',nullif(t.topic,''),t.title) skill,
      sum(coalesce(s.awarded,CASE WHEN o.correct THEN 1 ELSE 0 END))::int score,
      sum(coalesce((q.spec->>'points')::int,1))::int total,count(*)::int questions,
      (array_agg(a.id::text ORDER BY a.id DESC) FILTER(WHERE coalesce(s.awarded,CASE WHEN o.correct THEN 1 ELSE 0 END)<coalesce((q.spec->>'points')::int,1)))[1] retry
    FROM attempts a JOIN tests t ON t.id=a.test_id JOIN student_answers s ON s.attempt_id=a.id JOIN questions q ON q.id=s.question_id
    LEFT JOIN answer_options o ON o.id=s.option_id WHERE a.student_id=$1 AND NOT a.pending AND t.id=ANY($2::int[])
    GROUP BY 1 ORDER BY sum(coalesce(s.awarded,CASE WHEN o.correct THEN 1 ELSE 0 END))::numeric/sum(coalesce((q.spec->>'points')::int,1)),1`,
          user.id,
          tests.filter((t) => t.reviewable).map((t) => t.id),
        )
      : [];
  const bank =
    teacher && (full || query.page === "bank")
      ? await sql(
          "SELECT id::text,prompt,labels,correct,spec FROM question_bank WHERE teacher_id=$1 ORDER BY id DESC",
          user.id,
        )
      : [];
  const drafts =
    teacher &&
    (full || ["teacher", "edit_test"].includes(query.page) || !query.page)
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
    extensions,
    knowledge,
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
