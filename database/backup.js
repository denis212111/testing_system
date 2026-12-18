const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pool } = require("./db");

async function backup() {
  const folder = path.resolve(process.env.BACKUP_DIR || "backups");
  if (
    folder === path.resolve("static") ||
    folder.startsWith(path.resolve("static") + path.sep)
  )
    throw Error("Выберите непубличную папку для резервных копий");
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  const filename = path.join(
    folder,
    "zachet-" + new Date().toISOString().replaceAll(":", "-") + ".dump",
  );
  const file = await fs.open(filename + ".partial", "wx", 0o600);
  try {
    await new Promise((resolve, reject) => {
      const job = spawn(
        "pg_dump",
        [
          "--no-password",
          "--format=custom",
          "--exclude-table-data=web_sessions",
          "--exclude-table-data=service_keys",
        ],
        {
          env: {
            ...process.env,
            PGHOST: pool.options.host,
            PGDATABASE: pool.options.database,
          },
          stdio: ["ignore", file.fd, "inherit"],
        },
      );
      job.once("error", reject);
      job.once("close", (code) =>
        code === 0 ? resolve() : reject(Error("Ошибка pg_dump " + code)),
      );
    });
  } finally {
    await file.close();
  }
  await fs.rename(filename + ".partial", filename);
  return filename;
}
function schedule() {
  if (!process.env.BACKUP_DIR) return;
  async function run() {
    try {
      console.log("Копия сохранена", await backup());
    } catch (error) {
      console.error("Не удалось создать копию", error.message);
    }
    setTimeout(run, 86400000).unref();
  }
  run();
}
if (require.main === module)
  backup()
    .then(console.log)
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
module.exports = { backup, schedule };
