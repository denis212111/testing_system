const { addQuestion } = require("./db");
const { check } = require("./runs");

// Snapshot before each committed edit. A rollback also rolls back the snapshot.
async function snapshot(sql, id, action) {
  await sql(
    `INSERT INTO test_versions(test_id,action,snapshot)
    SELECT t.id,$2,jsonb_build_object('title',title,'topic',topic,'folder',folder,'group_id',group_id,
    'duration_minutes',duration_minutes,'shuffle',shuffle,'max_attempts',max_attempts,'due_at',due_at,
    'published',published,'archived',archived,'questions',coalesce((
      SELECT jsonb_agg(row_to_json(items) ORDER BY items.id) FROM (
        SELECT q.id,q.prompt,array_agg(o.label ORDER BY o.id) labels,
        array_position(array_agg(o.correct ORDER BY o.id),true)-1 correct
        FROM questions q JOIN answer_options o ON o.question_id=q.id WHERE q.test_id=t.id GROUP BY q.id
      ) items),'[]')) FROM tests t WHERE t.id=$1`,
    id,
    action,
  );
}

async function restoreVersion(sql, test, version) {
  const [row] = await sql(
    "SELECT snapshot FROM test_versions WHERE test_id=$1 AND id=$2",
    test.id,
    version,
  );
  check(row);
  const v = row.snapshot;
  const [draft] = await sql(
    `INSERT INTO tests(teacher_id,title,topic,folder,group_id,duration_minutes,shuffle,max_attempts,due_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,CASE WHEN $9::timestamptz>now() THEN $9 END) RETURNING id`,
    test.teacher_id,
    v.title,
    v.topic,
    v.folder,
    v.group_id,
    v.duration_minutes,
    v.shuffle,
    v.max_attempts,
    v.due_at,
  );
  for (const q of v.questions)
    await addQuestion(sql, draft.id, q.prompt, q.labels, q.correct);
  return { test_id: draft.id };
}
module.exports = { snapshot, restoreVersion };
