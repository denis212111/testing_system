const { pool, transaction } = require("./database/db");

const port = Number(process.env.PORT || 5001);

async function start() {
  // Новую базу по-прежнему создаёт init-db. Старую обновляем одной транзакцией.
  const { rows } = await pool.query(
    "SELECT to_regclass('service_keys') AS installed",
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
  if (!process.env.SESSION_SECRET) {
    const {
      rows: [key],
    } = await pool.query(
      "INSERT INTO service_keys(name,secret) VALUES('session',$1) ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING secret",
      [require("node:crypto").randomBytes(32).toString("hex")],
    );
    process.env.SESSION_SECRET = key.secret;
  }
  const app = require("./server/app");
  app.listen(port, "127.0.0.1", () => {
    console.log("http://127.0.0.1:" + port);
    require("./database/backup").schedule();
  });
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
