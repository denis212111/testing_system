const router = require("express").Router();
const { transaction, hash, matches } = require("../database/db");
const state = require("../database/state");
const teacherAction = require("../database/teacher");
const { studentAction, check } = require("../database/runs");
const html = require("node:fs").readFileSync(__dirname + "/../index.html", "utf8");

async function current(sql, req) {
  if (!req.session.uid) return;
  const [user] = await sql(
    "SELECT id,username,role,session_version FROM users WHERE id=$1 AND session_version=$2",
    req.session.uid,
    req.session.version,
  );
  return user;
}
router.get(["/", "/index.html"], async (req, res) => {
  const data = await transaction(async (sql) => {
    const user = await current(sql, req);
    return user
      ? state(sql, user)
      : { users: [], groups: [], tests: [], runs: [] };
  });
  res.send(
    html.replace(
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
router.post("/api/:action", async (req, res) => {
  const action = req.params.action,
    f = req.body;
  if (action === "logout") return req.session.destroy(() => res.json({}));
  const result = await transaction(async (sql) => {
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
          account && (await matches(f.password, account.password_hash)),
          "Неверный логин или пароль",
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
      return { account: created };
    }
    const user = await current(sql, req);
    check(user, "Войдите заново");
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
        "UPDATE users SET password_hash=$2,session_version=session_version+1 WHERE id=$1 RETURNING id,session_version",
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
