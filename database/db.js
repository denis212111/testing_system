const { Pool } = require("pg");
const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
if (require("node:fs").existsSync(".env")) process.loadEnvFile(".env");
const pool = new Pool({
  host:
    process.env.PGHOST ||
    (process.platform === "darwin" ? "/tmp" : "localhost"),
  database: process.env.PGDATABASE || "testing_system",
});

async function transaction(fn) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const rows = async (sql, ...args) => (await db.query(sql, args)).rows;
    const result = await fn(rows);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
// Совместимость с паролями Werkzeug из прежней базы.
async function hash(password, salt = randomBytes(16).toString("hex")) {
  const key = await derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 67108864,
  });
  return ["scrypt:32768:8:1", salt, key.toString("hex")].join("$");
}
async function matches(password, stored) {
  const [, salt] = stored.split("$");
  const candidate = Buffer.from(await hash(password, salt));
  const expected = Buffer.from(stored);
  return (
    candidate.length === expected.length && timingSafeEqual(candidate, expected)
  );
}
async function addQuestion(sql, test, prompt, labels, correct, spec = {}) {
  const [{ id }] = await sql(
    "INSERT INTO questions(test_id,prompt,spec) VALUES($1,$2,$3) RETURNING id",
    test,
    prompt,
    spec,
  );
  await options(sql, id, labels, spec.keys || correct);
}
async function options(sql, id, labels, correct) {
  await sql(
    `INSERT INTO answer_options(question_id,label,correct)
     SELECT $1,label,(pos-1)=ANY($3::int[]) FROM unnest($2::text[]) WITH ORDINALITY AS o(label,pos)
     ORDER BY pos`,
    id,
    labels,
    [correct].flat(),
  );
}
module.exports = { pool, transaction, hash, matches, addQuestion, options };
