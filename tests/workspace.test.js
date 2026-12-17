const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { pool, hash, matches } = require("../database/db");
const teacherAction = require("../database/teacher");
const { studentAction } = require("../database/runs");
const state = require("../database/state");
const { issueCode, recover } = require("../server/recovery");
const schema = readFileSync(require.resolve("../database/schema.sql"), "utf8");

after(() => pool.end());

// Схема создаётся внутри транзакции. Рабочие таблицы не видны в search_path.
async function fixture(t) {
  const client = await pool.connect();
  t.after(async () => {
    try {
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });
  const sql = async (query, ...values) =>
    (await client.query(query, values)).rows;
  await sql("BEGIN");
  await sql("CREATE SCHEMA zachet_test_" + process.pid);
  await sql("SET LOCAL search_path TO zachet_test_" + process.pid);
  await sql(schema);
  const [teacher, student, other] =
    await sql(`INSERT INTO users(username,role,password_hash)
     VALUES('teacher','teacher',''),('student','student',''),('other','teacher','') RETURNING *`);
  const teach = (action, data, who = teacher) =>
    teacherAction(sql, who, action, data);
  const study = (action, data) => studentAction(sql, student, action, data);
  const read = (who = student) => state(sql, who);
  const { test_id } = await teach("new", { title: "Дроби" });
  const row = { prompt: "1/2 + 1/2", option: ["1", "2", "3"], correct: "0" };
  await teach("add", { test_id, ...row });
  return { sql, teacher, student, other, teach, study, read, test_id, row };
}

test("Приглашения, роли, избранное и уведомления", async (t) => {
  const { teach, study, read, teacher, other, test_id } = await fixture(t);
  await teach("create", { name: "ИС-5" });
  const [group] = (await read(teacher)).groups;
  await assert.rejects(teach("rotate", { group_id: group.id }, other));
  await teach("settings", {
    test_id,
    group_id: group.id,
    due_at: new Date(Date.now() + 3600000).toISOString(),
  });
  await teach("publish", { test_id });
  assert.equal((await read()).tests.length, 0);
  await assert.rejects(study("start", { test_id }));
  await teach("rotate", { group_id: group.id });
  await assert.rejects(study("join", { code: group.invite_code }));
  await study("join", {
    code: (await read(teacher)).groups[0].invite_code.toLowerCase(),
  });
  await study("favorite", { test_id, enabled: true });
  const data = await read();
  assert.equal(data.tests[0].favorite, true);
  assert.equal(data.groups[0].invite_code, null);
  assert.deepEqual(data.notifications.map((e) => e.kind).sort(), [
    "due",
    "new",
  ]);
  await teach("archive", { test_id });
  assert.equal((await read()).tests.length, 0);
  await assert.rejects(study("start", { test_id }));
  await teach("restore", { test_id });
  assert.equal((await read()).tests[0].favorite, true);
});

test("Две попытки, порядок вопросов, скрытые ответы, история и архив", async (t) => {
  const { teach, study, read, teacher, test_id, row, sql } = await fixture(t);
  await teach("import", {
    test_id,
    rows: [
      { ...row, prompt: "2/2" },
      { ...row, prompt: "3/3" },
    ],
  });
  await teach("settings", { test_id, shuffle: true, max_attempts: "2" });
  await teach("publish", { test_id });
  for (const attempt_no of [1, 2]) {
    assert.equal((await read()).tests[0].questions.length, 0);
    await study("start", { test_id, attempt_no });
    await study("start", { test_id, attempt_no });
    const [{ question_order }] = await sql(
      "SELECT question_order FROM test_runs",
    );
    assert.equal(new Set(question_order).size, 3);
    for (const id of question_order) {
      const [q] = (await read()).tests[0].questions;
      assert.equal(q.id, String(id));
      assert(!q.options.some((o) => "correct" in o));
      const data = {
        attempt_no,
        test_id,
        question_id: q.id,
        option_id: q.options[attempt_no - 1].id,
      };
      if (attempt_no === 2)
        await assert.rejects(study("answer", { ...data, attempt_no: 1 }));
      await study("answer", data);
      await assert.rejects(study("answer", data));
    }
  }
  await assert.rejects(study("start", { test_id, attempt_no: 3 }));
  await teach("archive", { test_id });
  const result = await read();
  assert.equal(result.tests[0].questions.length, 3);
  assert.deepEqual(
    result.runs.map((r) => r.score),
    [0, 3],
  );
  assert.equal((await read(teacher)).notifications.length, 2);
  await sql(schema);
  assert.equal((await read()).runs.length, 2);
});

test("Таймер сохраняет пропуски и завершает начатую попытку ровно один раз", async (t) => {
  const { teach, study, read, sql, test_id } = await fixture(t);
  await teach("publish", { test_id });
  await study("start", { test_id });
  await teach("archive", { test_id });
  await sql("UPDATE test_runs SET expires_at=now()-interval '1 minute'");
  await read();
  const result = await read();
  assert.equal(result.runs.length, 1);
  assert.equal(result.runs[0].score, 0);
  assert.equal(result.tests[0].reviewable, true);
});

test("Банк, импорт и копии принадлежат преподавателю", async (t) => {
  const { teach, read, teacher, other, test_id, row } = await fixture(t);
  const [q] = (await read(teacher)).tests[0].questions;
  await assert.rejects(teach("copy", { test_id }, other));
  await assert.rejects(teach("save_bank", { question_id: q.id }, other));
  await teach("save_bank", { question_id: q.id });
  const [saved] = (await read(teacher)).bank;
  assert.equal((await read(other)).bank.length, 0);
  const copy = await teach("copy", { test_id });
  await teach("from_bank", { ...copy, saved: [saved.id], questions: [q.id] });
  await teach("delete_bank", { id: saved.id });
  await assert.rejects(
    teach("import", { ...copy, rows: [{ ...row, correct: "3" }] }),
  );
  const [draft] = (await read(teacher)).tests;
  assert.equal(draft.published, false);
  assert.equal(draft.questions.length, 3);
  assert(draft.questions.every((q) => q.options[0].correct));
});

test("Восстановление пароля аннулирует код и версию сессии", async (t) => {
  const { student, sql } = await fixture(t);
  const password = "Test-current-14";
  await sql(
    "UPDATE users SET password_hash=$1 WHERE id=$2",
    await hash(password),
    student.id,
  );
  const { code } = await issueCode(sql, student, {
    current_password: password,
  });
  const form = {
    username: student.username,
    code,
    new_password: "New-test-14",
    confirm_password: "New-test-14",
  };
  await assert.rejects(recover(sql, { ...form, code: "invalid" }));
  await recover(sql, form);
  await assert.rejects(recover(sql, form));
  const [record] = await sql("SELECT * FROM users WHERE id=$1", student.id);
  assert.equal(record.session_version, 1);
  assert(await matches(form.new_password, record.password_hash));
});

test("Автосохранение изолировано по преподавателю и не публикует правки", async (t) => {
  const { teach, read, teacher, other, test_id } = await fixture(t);
  const request = {
    test_id,
    fieldset: "rename",
    payload: { original: '["Дроби"]', values: ["Дроби и проценты"] },
  };
  await teach("draft", request);
  await assert.rejects(teach("draft", request, other));
  const data = await read(teacher);
  assert.equal(data.tests[0].title, "Дроби");
  assert.deepEqual(data.drafts["rename:" + test_id + ":"], request.payload);
  assert.deepEqual((await read(other)).drafts, {});
  assert.deepEqual((await read()).drafts, {});
  await teach("rename", { test_id, title: "Дроби и проценты" });
  assert.deepEqual((await read(teacher)).drafts, {});
});
