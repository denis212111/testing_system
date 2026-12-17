const { pool, hash } = require("./db");
const { randomBytes } = require("node:crypto");
async function create() {
  const name = process.argv[2]?.trim();
  if (!name || name.length > 80) throw Error("Укажите логин администратора");
  const password = randomBytes(18).toString("base64url");
  const result = await pool.query(
    `INSERT INTO users(username,password_hash,role)
    SELECT $1,$2,'admin' WHERE NOT EXISTS(SELECT FROM users WHERE lower(username)=lower($1))`,
    [name, await hash(password)],
  );
  if (!result.rowCount) throw Error("Логин занят");
  console.log("Первичный пароль (смените в профиле):", password);
}
create()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
