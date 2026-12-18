const notifications = require("../database/notifications");
const { issueCode, recover } = require("./recovery");
const router = require("express").Router();
const { pool, transaction, hash, matches } = require("../database/db");
const state = require("../database/state");
const teacherAction = require("../database/teacher");
const { studentAction, check } = require("../database/runs");
const { readFile } = require("node:fs/promises");

async function current(sql, req) {
  if (!req.session.uid) return;
  const [user] = await sql(
    "SELECT id,username,role,session_version FROM users WHERE id=$1 AND session_version=$2 AND NOT disabled" +
      (req.method === "POST" ? " FOR UPDATE" : ""),
    req.session.uid,
    req.session.version,
  );
  return user;
}
const pages = new Set([
  "index",
  "overview",
  "admin",
  "people",
  "structure",
  "audit",
  "demo",
  "teacher",
  "student",
  "register",
  "login",
  "recover",
  "account_profile",
  "account",
  "settings",
  "groups",
  "reports",
  "archive",
  "bank",
  "analytics",
  "preview",
  "edit_test",
  "results",
  "calendar",
  "join",
  "favorites",
  "practice",
  "knowledge",
  "take_test",
  "result",
]);
router.get(["/", "/index.html"], async (req, res, next) => {
  if (req.query.page && !pages.has(req.query.page)) return next();
  // Express читает скрипты с диска при каждом запросе. Обновляем и список подключений.
  const html = await readFile(__dirname + "/../index.html", "utf8");
  const data = await transaction(async (sql) => {
    const user = await current(sql, req);
    return user
      ? state(sql, user, req.query)
      : {
          organization: (await sql("SELECT name,logo FROM organization"))[0],
          users: [],
          groups: [],
          tests: [],
          runs: [],
        };
  });
  const role = data.users.find((u) => u.id === data.userId)?.role || "guest";
  const page = html.replace(
    /<(?:script|link) data-roles="([^"]+)"[^>]*>(?:<\/script>)?/g,
    (tag, roles) => (roles.split(" ").includes(role) ? tag : ""),
  );
  res.send(
    page.replace(
      "<!-- STATE -->",
      () =>
        '<script type="application/json" id="state">' +
        JSON.stringify(data).replaceAll("<", "\\u003c") +
        "</script>",
    ),
  );
});
router.get("/templates/page.html", (req, res) =>
  res.redirect("/" + req.url.slice(req.path.length)),
);
router.get("/api/notifications", async (req, res) => {
  const items = await transaction(async (sql) => {
    const user = await current(sql, req);
    if (!user) return null;
    return notifications(sql, user);
  });
  if (!items) return res.status(401).json({ error: "Войдите заново" });
  res.json(items);
});
router.get("/api/qr/:id", async (req, res) => {
  const group = await transaction(async (sql) => {
    const user = await current(sql, req);
    if (user?.role !== "teacher") return;
    return (
      await sql(
        "SELECT invite_code FROM study_groups WHERE teacher_id=$1 AND id::text=$2",
        user.id,
        req.params.id,
      )
    )[0];
  });
  if (!group) return res.sendStatus(404);
  const code = group.invite_code;
  const payload = process.env.PUBLIC_URL
    ? new URL(
        "/?page=join&code=" + encodeURIComponent(code),
        process.env.PUBLIC_URL,
      ).href
    : code;
  res
    .type("png")
    .send(await require("qrcode").toBuffer(payload, { width: 320 }));
});
router.get("/api/media/:id", async (req, res) => {
  const image = await transaction(async (sql) => {
    const user = await current(sql, req);
    if (!user) return;
    const [row] = await sql(
      `SELECT image FROM question_media m WHERE m.id::text=$2 AND
      (m.teacher_id=$1 OR EXISTS(SELECT FROM questions q WHERE q.spec->>'image'=$2 AND
      (EXISTS(SELECT FROM test_runs r WHERE r.student_id=$1 AND r.test_id=q.test_id AND q.id=ANY(r.question_order))
       OR EXISTS(SELECT FROM student_answers s JOIN attempts a ON a.id=s.attempt_id WHERE a.student_id=$1 AND s.question_id=q.id))))`,
      user.id,
      req.params.id,
    );
    return row?.image;
  });
  if (!image) return res.sendStatus(404);
  res.set("X-Content-Type-Options", "nosniff").type("jpeg").send(image);
});
router.get("/api/sheet/:id", async (req, res) => {
  const data = await transaction(async (sql) => {
    const user = await current(sql, req);
    if (user?.role !== "teacher") return;
    const result = await state(sql, user, {
      page: "results",
      test_id: req.params.id,
      group: req.query.group,
    });
    const test = result.tests.find(
      (t) => t.id === req.params.id && t.published,
    );
    if (test)
      return { test, attempts: result.runs.filter((a) => a.test === test.id) };
  });
  if (!data) return res.sendStatus(404);
  res.json(data);
});
router.get("/api/report/:id", require("./report")(current));
router.post("/api/:action", async (req, res) => {
  const action = req.params.action,
    f = req.body;
  if (action === "logout") return req.session.destroy(() => res.json({}));
  const loginKey =
    action === "login"
      ? req.ip + "|" + String(f.username).trim().toLowerCase().slice(0, 80)
      : null;
  if (
    ["login", "register", "recover", "join", "recovery_code"].includes(action)
  ) {
    const { rows } = await pool.query(
      `INSERT INTO auth_limits(scope,subject,attempts,expires_at)
      VALUES($1,$2,1,now()+interval '10 minutes')
      ON CONFLICT(scope,subject) DO UPDATE SET
      attempts=CASE WHEN auth_limits.expires_at<=now() THEN 1 ELSE auth_limits.attempts+1 END,
      expires_at=CASE WHEN auth_limits.expires_at<=now() THEN excluded.expires_at ELSE auth_limits.expires_at END
      RETURNING attempts`,
      [action, loginKey || String(req.session.uid || req.ip)],
    );
    if (rows[0].attempts > 20)
      return res
        .status(429)
        .json({ error: "Слишком много запросов. Повторите через 10 минут." });
  }
  const result = await transaction(async (sql) => {
    if (action === "recover") return recover(sql, f);
    if (action === "register" || action === "login") {
      const name = f.username?.trim();
      check(
        name &&
          name.length <= 80 &&
          typeof f.password === "string" &&
          f.password.length <= 128,
        "Проверьте логин и пароль",
      );
      const [account] = await sql(
        "SELECT * FROM users WHERE lower(username)=lower($1)",
        name,
      );
      if (action === "login") {
        check(
          account &&
            !account.disabled &&
            (await matches(f.password, account.password_hash)),
          "Неверный логин или пароль",
        );
        await sql(
          "INSERT INTO audit_events(actor,action) VALUES($1,'login')",
          account.id,
        );
        await sql(
          "DELETE FROM auth_limits WHERE scope='login' AND subject=$1",
          loginKey,
        );
        return { account };
      }
      check(!account, "Логин занят");
      check(
        f.password.length >= 8 && f.password === f.confirm_password,
        "Проверьте пароль и повтор",
      );
      const [created] = await sql(
        "INSERT INTO users(username,password_hash,role) VALUES($1,$2,'student') RETURNING id,session_version",
        name,
        await hash(f.password),
      );
      await sql(
        "INSERT INTO audit_events(actor,action) VALUES($1,'register')",
        created.id,
      );
      return { account: created };
    }
    const user = await current(sql, req);
    check(user, "Войдите заново");
    if (
      ![
        "read",
        "draft",
        "answer",
        "save_progress",
        "advance",
        "submit",
      ].includes(action)
    ) {
      const target =
        user.role === "admin" && action === "access"
          ? [f.member_id, f.role, f.disabled ? "блокировка" : "доступ"].join(
              " · ",
            )
          : f.test_id || f.attempt_id || f.group_id || f.name || "";
      await sql(
        "INSERT INTO audit_events(actor,action,target) VALUES($1,$2,$3)",
        user.id,
        action,
        String(target).slice(0, 120),
      );
    }
    if (action === "recovery_code") return issueCode(sql, user, f);
    if (action === "read") {
      check(Array.isArray(f.keys) && f.keys.length <= 50);
      const items = await notifications(sql, user);
      const keys = items
        .map((e) => e.key)
        .filter((key) => f.keys.includes(key));
      await sql(
        "INSERT INTO notification_reads(user_id,event_key) SELECT $1,unnest($2::text[]) ON CONFLICT DO NOTHING",
        user.id,
        keys,
      );
      return;
    }
    if (action === "change_password") {
      const [row] = await sql(
        "SELECT password_hash FROM users WHERE id=$1 FOR UPDATE",
        user.id,
      );
      check(
        await matches(f.current_password, row.password_hash),
        "Неверный текущий пароль",
      );
      check(
        f.new_password === f.confirm_password &&
          f.new_password.length >= 8 &&
          f.new_password.length <= 128,
        "Проверьте новый пароль",
      );
      const [updated] = await sql(
        "UPDATE users SET recovery_hash=NULL,password_hash=$2,session_version=session_version+1 WHERE id=$1 RETURNING id,session_version",
        user.id,
        await hash(f.new_password),
      );
      return { account: updated };
    }
    if (action === "account_profile") {
      check(!f.avatar || f.avatar.startsWith("data:image/jpeg;base64,"));
      await sql(
        `INSERT INTO profiles(user_id,full_name,institution,about,avatar) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(user_id) DO UPDATE SET full_name=excluded.full_name,institution=excluded.institution,about=excluded.about,avatar=excluded.avatar`,
        user.id,
        f.full_name.trim(),
        f.institution,
        f.about,
        f.avatar ? Buffer.from(f.avatar.split(",")[1], "base64") : null,
      );
      return;
    }
    if (user.role === "admin")
      return require("../database/admin").adminAction(sql, user, action, f);
    return user.role === "teacher"
      ? teacherAction(sql, user, action, f)
      : studentAction(sql, user, action, f);
  });
  if (result?.account) {
    await new Promise((resolve, reject) =>
      req.session.regenerate((err) => (err ? reject(err) : resolve())),
    );
    req.session.uid = result.account.id;
    req.session.version = result.account.session_version;
    return res.json({});
  }
  res.json(result || {});
});

module.exports = router;
