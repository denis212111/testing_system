const { pool, transaction } = require("./database/db");
const app = require("./server/app");
const port = Number(process.env.PORT || 5001);

async function start() {
  // Новую базу по-прежнему создаёт init-db. Старую обновляем одной транзакцией.
  const { rows } = await pool.query(
    "SELECT to_regclass('test_versions') AS installed",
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
  if (error.code === "ENOENT" && error.address === "/tmp/.s.PGSQL.5432") {
    console.error(
      "Сокет PostgreSQL не найден. Проверьте, запущена ли база данных.",
    );
    if (
      require("node:fs").existsSync(
        "/opt/homebrew/var/postgresql@18/PG_VERSION",
      )
    ) {
      console.error("Для запуска локальной PostgreSQL 18 выполните команду");
      console.error(
        "pg_ctl -D /opt/homebrew/var/postgresql@18 -l /opt/homebrew/var/log/postgresql@18.log start",
      );
    }
    console.error(
      "Если база уже запущена, проверьте PGHOST и PGPORT. Затем повторите npm start.",
    );
  } else {
    console.error("Не удалось запустить Зачёт.", error.message);
    if (error.code === "42P01")
      console.error("Проверьте схему базы командой npm run init-db.");
  }
  await pool.end();
  process.exitCode = 1;
});
