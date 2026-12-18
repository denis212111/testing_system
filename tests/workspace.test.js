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

test("Папки и версии не раскрывают ответы, восстановление сохраняет исходник", async (t) => {
  const { teach, read, teacher, other, test_id, sql } = await fixture(t);
  await teach("folder", { test_id, folder: "Математика / Осень" });
  await teach("rename", { test_id, title: "Дроби 2" });
  await teach("publish", { test_id });
  const query = { page: "edit_test", test_id: String(test_id) };
  const history = (await state(sql, teacher, query)).versions;
  assert.equal(history.length, 4);
  const old = history.find((v) => v.action === "rename");
  const detailed = await state(sql, teacher, { ...query, version: old.id });
  assert.equal(detailed.versions.filter((v) => v.detail).length, 1);
  assert.equal(
    detailed.versions.find((v) => v.detail).detail.questions[0].correct,
    0,
  );
  assert.deepEqual((await state(sql, other, query)).versions, []);
  assert.deepEqual((await read()).versions, []);
  assert.equal((await read()).tests[0].folder, null);
  await assert.rejects(
    teach("version", { test_id, version_id: old.id }, other),
  );
  const copy = await teach("version", { test_id, version_id: old.id });
  const [draft, original] = (await read(teacher)).tests;
  assert.equal(draft.id, String(copy.test_id));
  assert.equal(draft.title, "Дроби");
  assert.equal(draft.folder, "Математика / Осень");
  assert.equal(draft.published, false);
  assert.equal(draft.questions[0].options[0].correct, true);
  assert.equal(original.title, "Дроби 2");
  assert.equal(original.published, true);
});

test("Отзыв виден автору попытки и порождает новое уведомление при изменении", async (t) => {
  const { teach, study, read, other, test_id, sql } = await fixture(t);
  await teach("publish", { test_id });
  await study("start", { test_id });
  const [question] = (await read()).tests[0].questions;
  const { attempt_id } = await study("answer", {
    test_id,
    question_id: question.id,
    option_id: question.options[1].id,
  });
  const form = { attempt_id, feedback: "Повторите дроби" };
  await assert.rejects(teach("feedback", form, other));
  await teach("feedback", form);
  const data = await read();
  assert.equal(data.runs[0].feedback, form.feedback);
  assert.equal(data.notifications[0].kind, "feedback");
  const [stranger] = await sql(
    "INSERT INTO users(username,password_hash,role) VALUES('guest','','student') RETURNING *",
  );
  const visible = await read(stranger);
  assert.equal(visible.runs.length, 0);
  assert(!visible.notifications.some((e) => e.kind === "feedback"));
  await teach("feedback", { attempt_id, feedback: "Исправлено" });
  assert.notEqual(
    (await read()).notifications[0].key,
    data.notifications[0].key,
  );
  await teach("feedback", { attempt_id, feedback: "" });
  assert.deepEqual((await read()).notifications, []);
});

test("Администратор управляет структурой и доступом без передачи паролей и учебных ответов", async (t) => {
  const { sql, student, teacher, read } = await fixture(t);
  const { adminAction } = require("../database/admin");
  const [admin] = await sql(
    "INSERT INTO users(username,password_hash,role) VALUES('admin','private','admin') RETURNING *",
  );
  const manage = (action, f) => adminAction(sql, admin, action, f);
  await assert.rejects(adminAction(sql, teacher, "faculty", { name: "ИТ" }));
  await manage("faculty", { name: "ИТ" });
  const [faculty] = (await read(admin)).admin.faculties;
  await manage("program", { faculty_id: faculty.id, name: "Информатика" });
  const [program] = (await read(admin)).admin.programs;
  await manage("organization", { name: "Колледж", logo: "" });
  await manage("access", {
    member_id: student.id,
    role: "teacher",
    disabled: true,
    program_id: program.id,
  });
  const [changed] = await sql("SELECT * FROM users WHERE id=$1", student.id);
  assert.equal(changed.session_version, 1);
  assert.equal(changed.disabled, true);
  assert.equal(changed.role, "teacher");
  assert.equal(String(changed.program_id), program.id);
  await assert.rejects(
    manage("access", { member_id: admin.id, role: "teacher" }),
  );
  await assert.rejects(
    manage("access", { member_id: teacher.id, role: "student" }),
  );
  await assert.rejects(
    manage("enroll", { role: "admin", name: "root", password: "password123" }),
  );
  const data = await read(admin);
  assert.equal(data.organization.name, "Колледж");
  assert.deepEqual(data.tests, []);
  assert(!JSON.stringify(data).includes("private"));
  assert.equal((await read(teacher)).admin, undefined);
});

test("Демонстрационные сдачи соответствуют ответам", async (t) => {
  const { sql, teacher, student } = await fixture(t);
  const { addQuestion } = require("../database/db");
  for (const [title, topic, questions] of require("../database/demo")) {
    const [test] = await sql(
      "INSERT INTO tests(teacher_id,title,topic,published) VALUES($1,$2,$3,true) RETURNING id",
      teacher.id,
      title,
      topic,
    );
    for (const q of questions) await addQuestion(sql, test.id, ...q);
  }
  await sql(
    "UPDATE tests SET teacher_id=(SELECT id FROM users WHERE username='other') WHERE NOT published",
  );
  await require("../database/demo-activity")(sql);
  const bad =
    await sql(`SELECT a.id FROM attempts a LEFT JOIN student_answers s ON s.attempt_id=a.id
    LEFT JOIN answer_options o ON s.option_id=o.id GROUP BY a.id
    HAVING count(o.id)<>a.total OR count(*) FILTER(WHERE o.correct)<>a.score`);
  assert.deepEqual(bad, []);
  assert.equal((await state(sql, student)).runs.length, 4);
});

test("HTTP: PDF и QR доступны только владельцу, блокировка завершает сеанс", async (t) => {
  const { sql, teach, teacher, test_id } = await fixture(t);
  const http = require("node:http");
  const { once } = require("node:events");
  const app = require("../server/app");
  const password = "Only-test-751";
  await sql("UPDATE users SET password_hash=$1", await hash(password));
  await teach("publish", { test_id });
  await teach("create", { name: "ИС-21" });
  const [group] = await sql("SELECT id FROM study_groups");
  t.mock.method(pool, "query", async (q, args = []) => ({
    rows: await sql(q, ...args),
  }));
  // HTTP requests share the rollback-only fixture, each with a separate savepoint.
  const statements = {
    BEGIN: "SAVEPOINT request",
    COMMIT: "RELEASE SAVEPOINT request",
    ROLLBACK: "ROLLBACK TO request",
  };
  t.mock.method(pool, "connect", async () => ({
    query: async (q, args = []) => ({
      rows: await sql(statements[q] || q, ...args),
    }),
    release() {},
  }));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const host = "127.0.0.1:" + (process.env.PORT || 5001);
  async function request(path, cookie = "", data) {
    const req = http.request({
      host: "127.0.0.1",
      port: server.address().port,
      path,
      method: data ? "POST" : "GET",
      headers: {
        host,
        origin: "http://" + host,
        cookie,
        "Content-Type": "application/json",
      },
    });
    req.end(data && JSON.stringify(data));
    const [res] = await once(req, "response");
    const chunks = [];
    for await (const chunk of res) chunks.push(chunk);
    return {
      status: res.statusCode,
      body: Buffer.concat(chunks),
      cookie: res.headers["set-cookie"]?.[0].split(";")[0],
    };
  }
  const guest = await request("/");
  assert.doesNotMatch(guest.body.toString(), /fflate.js|builder.js|test.js/);
  assert.match(guest.body.toString(), /landing.js/);
  const qr = "/api/qr/" + group.id;
  const report = "/api/report/" + test_id;
  for (const name of ["student", "other", "teacher"]) {
    const auth = await request("/api/login", "", { username: name, password });
    assert.equal(auth.status, 200);
    const home = await request("/", auth.cookie);
    assert.equal(
      home.body.toString().includes("fflate.js"),
      name !== "student",
    );
    assert.equal(
      home.body.toString().includes("/js/test.js"),
      name === "student",
    );
    const image = await request(qr, auth.cookie);
    const pdf = await request(report, auth.cookie);
    const sheet = await request("/api/sheet/" + test_id, auth.cookie);
    assert.equal(sheet.status, name === "teacher" ? 200 : 404);
    if (name === "teacher") {
      assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
      assert.equal(image.body.subarray(1, 4).toString(), "PNG");
      await sql("UPDATE users SET disabled=true WHERE id=$1", teacher.id);
      assert.equal((await request(report, auth.cookie)).status, 404);
      assert.equal(
        (await request("/api/login", "", { username: name, password })).status,
        400,
      );
    } else {
      assert.equal(image.status, 404);
      assert.equal(pdf.status, 404);
    }
  }
});

test("Новые форматы, возврат, баллы, ручная проверка и карта знаний", async (t) => {
  const { sql, student, teacher, other, teach, study, test_id } =
    await fixture(t);
  const rows = [
    {
      kind: "multi",
      correct: ["0", "2"],
      option: ["A", "B", "C", "D"],
      explanation: "private",
      points: 2,
    },
    { kind: "text", option: ["Синий цвет", "Голубой"] },
    { kind: "match", option: ["1", "2"], pair: ["б", "а"] },
    { kind: "order", option: ["В", "Б", "А"] },
    { kind: "essay", points: 5 },
  ];
  for (const row of rows)
    await teach("add", { test_id, prompt: row.kind, skill: "Навык", ...row });
  await teach("settings", { test_id, scale: [40, 60, 80] });
  await teach("publish", { test_id });
  await study("start", { test_id });
  const take = () =>
    state(sql, student, { page: "take_test", test_id: String(test_id) });
  const data = await take();
  const [one, multi, text, match, order, essay] = data.tests[0].questions;
  assert.equal(text.options.length, 0);
  assert(!JSON.stringify(data).includes("private"));
  assert.equal(multi.spec.keys, undefined);
  assert.equal(match.spec.pairs, undefined);
  assert.equal(order.options[0].id, undefined);
  assert.equal(one.options[0].correct, undefined);
  let revision = 0;
  async function save(q, value, flag = false) {
    const r = await study("save_progress", {
      test_id,
      question_id: q.id,
      value,
      flag,
      revision,
    });
    revision = r.revision;
  }
  await save(essay, "Мой ответ", true);
  assert.deepEqual(
    await study("save_progress", {
      test_id,
      revision: 0,
      question_id: essay.id,
      value: "Мой ответ",
      flag: true,
    }),
    { revision: 1 },
  );
  await assert.rejects(
    study("save_progress", {
      test_id,
      revision: 0,
      question_id: essay.id,
      value: "Другая вкладка",
      flag: true,
    }),
  );
  await assert.rejects(study("submit", { test_id, revision: 0 }));
  await assert.rejects(save(one, multi.options[0].id));
  await assert.rejects(save(multi, [multi.options[0].id, multi.options[0].id]));
  await assert.rejects(save(order, ["В", "Б", "Чужой"]));
  await save(multi, [multi.options[2].id, multi.options[0].id]);
  await save(one, one.options[0].id);
  await save(one, null);
  await save(text, "  сИний   цвет ");
  await save(match, ["б", ""]);
  await save(match, ["б", "а"]);
  await save(order, ["В", "Б", "А"]);
  const restored = (await take()).runs[0];
  assert.deepEqual(restored.flags, [+essay.id]);
  assert.deepEqual(restored.answers[order.id], ["В", "Б", "А"]);
  const { attempt_id } = await study("submit", { test_id, revision });
  await assert.rejects(study("submit", { test_id, revision }));
  const result = async () =>
    (
      await state(sql, student, {
        page: "result",
        attempt_id: String(attempt_id),
      })
    ).runs[0];
  assert.equal((await result()).pending, true);
  const form = {
    attempt_id,
    question_id: essay.id,
    awarded: "4",
    note: "Хорошо",
  };
  await assert.rejects(teach("assess", form, other));
  await assert.rejects(teach("assess", { ...form, awarded: "6" }));
  await teach("assess", form);
  const a = await result();
  assert.equal(a.pending, false);
  assert(
    (await state(sql, student, {})).notifications.some(
      (e) => e.kind === "graded",
    ),
  );
  assert.equal(a.notes[essay.id], "Хорошо");
  assert.deepEqual([a.score, a.total], [9, 11]);
  assert.equal(require("../static/js/grading").mark(a), 5);
  const map = (await state(sql, student, { page: "knowledge" })).knowledge;
  assert.equal(map.find((r) => r.skill === "Навык").score, 9);
  const dashboard = await state(sql, teacher, { page: "overview" });
  assert.equal(dashboard.tests[0].questions.length, 0);
  assert.deepEqual(dashboard.runs[0].answers, {});
  assert.equal(
    (await state(sql, teacher, { page: "results", test_id: String(test_id) }))
      .runs[0].answers[essay.id],
    "Мой ответ",
  );
});

test("Адаптивная ветка, выборка и запрет досрочного разбора", async (t) => {
  const { sql, student, teach, study, test_id, row } = await fixture(t);
  for (const difficulty of [1, 3])
    await teach("add", {
      ...row,
      test_id,
      difficulty,
      prompt: "Уровень " + difficulty,
    });
  await teach("settings", {
    test_id,
    adaptive: true,
    sample: 2,
    max_attempts: 2,
  });
  await teach("publish", { test_id });
  for (const attempt_no of [1, 2]) {
    const base = { test_id, attempt_no };
    await study("start", base);
    const take = async () =>
      (
        await state(sql, student, {
          page: "take_test",
          test_id: String(test_id),
        })
      ).tests[0];
    const start = await take();
    assert.equal(start.questions.length, 1);
    assert.equal(start.question_count, 2);
    const [q] = start.questions;
    assert.equal(q.prompt, row.prompt);
    await assert.rejects(study("submit", { ...base, revision: 0 }));
    await assert.rejects(
      study("answer", {
        ...base,
        question_id: q.id,
        option_id: q.options[0].id,
      }),
    );
    const first = {
      ...base,
      question_id: q.id,
      value: q.options[attempt_no - 1].id,
    };
    const { question } = await study("advance", first);
    await assert.rejects(study("advance", first));
    assert.equal(question.prompt, attempt_no === 1 ? "Уровень 3" : "Уровень 1");
    assert.equal(question.options[0].correct, undefined);
    assert.equal((await take()).questions[0].id, question.id);
    const { attempt_id } = await study("advance", {
      ...base,
      question_id: question.id,
      value: question.options[0].id,
    });
    const result = await state(sql, student, {
      page: "result",
      attempt_id: String(attempt_id),
    });
    assert.equal(result.runs[0].total, 2);
    assert.equal(result.runs[0].score, 3 - attempt_no);
    assert.equal(result.tests[0].questions.length, attempt_no === 1 ? 0 : 2);
    if (attempt_no === 1) {
      assert.deepEqual(result.runs[0].awards, {});
      assert.deepEqual(
        (await state(sql, student, { page: "knowledge" })).knowledge,
        [],
      );
    }
  }
});

test("Отложенный доступ двум группам, индивидуальный срок, копия и версии", async (t) => {
  const { sql, teacher, student, other, teach, study, read, test_id } =
    await fixture(t);
  for (const name of ["А", "Б"]) await teach("create", { name });
  const groups = (await read(teacher)).groups;
  await study("join", { code: groups[1].invite_code });
  const group_ids = groups.map((g) => g.id);
  const later = (n) => new Date(Date.now() + 3600000 * n).toISOString();
  await assert.rejects(teach("settings", { test_id, scale: [50, 45, 95] }));
  await teach("settings", {
    test_id,
    group_ids,
    opens_at: later(1),
    due_at: later(2),
  });
  await teach("add", { test_id, kind: "essay", prompt: "Почему?", points: 5 });
  await teach("publish", { test_id });
  assert.equal((await read()).tests.length, 0);
  assert.deepEqual((await read()).notifications, []);
  await assert.rejects(study("start", { test_id }));
  await sql(
    "UPDATE tests SET opens_at=now(),published_at=now(),due_at=now()-interval '1 minute'",
  );
  await assert.rejects(study("start", { test_id }));
  const request = { test_id, member_id: student.id, until_at: later(4) };
  await assert.rejects(teach("extend", request, other));
  await teach("extend", request);
  assert.equal((await read()).tests[0].overdue, false);
  await study("start", { test_id });
  const [{ id }] = await sql(
    "SELECT id FROM test_versions WHERE action='publish'",
  );
  await teach("version", { test_id, version_id: id });
  await teach("copy", { test_id });
  for (const draft of (await read(teacher)).tests.slice(0, 2)) {
    assert.equal(draft.questions[1].spec.points, 5);
    assert.deepEqual(draft.group_ids.sort(), group_ids.sort());
  }
});

test("Банк сохраняет несколько правильных ответов и формат задания", async (t) => {
  const { teach, read, teacher, test_id, row } = await fixture(t);
  const q = (await read(teacher)).tests[0].questions[0];
  await teach("edit", {
    test_id,
    ...row,
    question_id: q.id,
    kind: "multi",
    correct: ["0", "2"],
  });
  await teach("save_bank", { question_id: q.id });
  const saved = (await read(teacher)).bank[0];
  await teach("from_bank", { test_id, saved: [saved.id] });
  const copy = (await read(teacher)).tests[0].questions[1];
  assert.equal(copy.spec.kind, "multi");
  assert.deepEqual(
    copy.options.map((o) => o.correct),
    [true, false, true],
  );
  await teach("settings", { test_id, sample: 5 });
  await assert.rejects(teach("publish", { test_id }));
});

test("Фильтр ведомости учитывает участников каждой назначенной группы", async (t) => {
  const { student, teacher, sql, study, teach, read, test_id } =
    await fixture(t);
  for (const name of ["1", "2"]) await teach("create", { name });
  const groups = (await read(teacher)).groups;
  await teach("members", { group_id: groups[1].id, student_id: [student.id] });
  await teach("settings", { test_id, group_ids: groups.map((g) => g.id) });
  await teach("publish", { test_id });
  await study("start", { test_id });
  await study("submit", { test_id, revision: 0 });
  const report = (group) =>
    state(sql, teacher, { page: "results", test_id: String(test_id), group });
  assert.equal((await report(groups[0].id)).runs.length, 0);
  assert.equal((await report(groups[1].id)).runs.length, 1);
  assert.equal((await report()).runs.length, 1);
});
