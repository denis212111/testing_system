const { createHash, randomBytes } = require("node:crypto");
const { matches, hash } = require("../database/db");
const { check } = require("../database/runs");

function digest(code) {
  return createHash("sha256").update(code).digest("hex");
}
async function issueCode(sql, user, f) {
  const [record] = await sql(
    "SELECT password_hash FROM users WHERE id=$1 AND session_version=$2 FOR UPDATE",
    user.id,
    user.session_version,
  );
  check(
    record &&
      typeof f.current_password === "string" &&
      (await matches(f.current_password, record.password_hash)),
    "Неверный текущий пароль",
  );
  const code = randomBytes(16).toString("hex").toUpperCase();
  await sql(
    "UPDATE users SET recovery_hash=$2 WHERE id=$1",
    user.id,
    digest(code),
  );
  return { code: code.match(/.{4}/g).join("-") };
}
async function recover(sql, f) {
  const code = String(f.code || "")
    .replace(/[-\s]/g, "")
    .toUpperCase();
  check(
    typeof f.new_password === "string" &&
      f.new_password.length >= 8 &&
      f.new_password.length <= 128 &&
      f.new_password === f.confirm_password,
    "Проверьте новый пароль и повтор",
  );
  const [user] = await sql(
    "SELECT id FROM users WHERE lower(username)=lower($1) AND recovery_hash=$2 FOR UPDATE",
    String(f.username || "").trim(),
    digest(code),
  );
  check(user, "Проверьте логин и резервный код");
  await sql(
    "UPDATE users SET recovery_hash=NULL,password_hash=$2,session_version=session_version+1 WHERE id=$1",
    user.id,
    await hash(f.new_password),
  );
}
module.exports = { issueCode, recover };
