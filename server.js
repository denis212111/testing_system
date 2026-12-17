const { pool, transaction } = require("./database/db");
const app = require("./server/app");
const port = Number(process.env.PORT || 5001);

async function start() {
  // Новую базу по-прежнему создаёт init-db. Старую обновляем одной транзакцией.
  const { rows } = await pool.query(
    "SELECT to_regclass('editor_drafts') AS installed",
  );
  if (!rows[0].installed) {
    await pool.query("SELECT id FROM users LIMIT 1");
    await transaction((sql) =>
      sql(
        require("node:fs").readFileSync(
          __dirname + "/database/schema.sql",
          "utf8",
        ),
      ),
    );
  }
  app.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
}
start().catch(async (error) => {
  console.error(
    "Не удалось запустить Зачёт. Проверьте PostgreSQL и npm run init-db.",
    error.message,
  );
  await pool.end();
  process.exitCode = 1;
});
