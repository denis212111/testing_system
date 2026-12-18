const { transaction, hash, addQuestion, pool } = require("./db");
transaction(async (sql) => {
  await sql(require("node:fs").readFileSync(__dirname + "/schema.sql", "utf8"));
  if (!process.argv.includes("--demo")) return;
  if ((await sql("SELECT 1 FROM users LIMIT 1")).length)
    throw Error("Демоданные доступны только для пустой базы");
  for (const role of ["teacher", "student", "admin"]) {
    const [{ id }] = await sql(
      "INSERT INTO users(username,role,password_hash) VALUES($1,$1,$2) RETURNING id",
      role,
      await hash(
        role === "teacher"
          ? "Teacher-demo1"
          : role === "admin"
            ? "Admin-demo1"
            : "Student-demo1",
      ),
    );
    if (role === "teacher")
      for (const [title, topic, questions] of require("./demo")) {
        const [test] = await sql(
          "INSERT INTO tests(teacher_id,title,topic,published) VALUES($1,$2,$3,true) RETURNING id",
          id,
          title,
          topic,
        );
        for (const q of questions) await addQuestion(sql, test.id, ...q);
      }
  }
  await require("./demo-activity")(sql);
  await require("./demo-assessments")(sql);
}).finally(() => pool.end());
