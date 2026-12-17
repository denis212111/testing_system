const { check } = require("./runs");
const { addQuestion, options } = require("./db");
module.exports = async function teacherAction(sql, user, action, f) {
  const title = f.title?.trim(),
    topic = f.topic?.trim();
  if (action === "create") {
    check(f.name?.trim());
    await sql(
      "INSERT INTO study_groups(teacher_id,name) VALUES($1,$2)",
      user.id,
      f.name.trim(),
    );
    return;
  }
  if (action === "members") {
    check(
      (
        await sql(
          "SELECT id FROM study_groups WHERE teacher_id=$1 AND id=$2 FOR UPDATE",
          user.id,
          f.group_id,
        )
      ).length,
    );
    await sql("DELETE FROM group_students WHERE group_id=$1", f.group_id);
    await sql(
      "INSERT INTO group_students SELECT $1,id FROM users WHERE role='student' AND id=ANY($2::int[])",
      f.group_id,
      f.student_id,
    );
    return;
  }
  if (action === "new") {
    check(title && title.length <= 120);
    const [test] = await sql(
      "INSERT INTO tests(teacher_id,title,topic) VALUES($1,$2,$3) RETURNING id",
      user.id,
      title,
      topic,
    );
    return { test_id: test.id };
  }
  const [test] = await sql(
    "SELECT * FROM tests WHERE id=$1 AND teacher_id=$2 FOR UPDATE",
    f.test_id,
    user.id,
  );
  check(test && (!test.published || action === "topic"));
  const id = test.id;
  switch (action) {
    case "topic":
      await sql("UPDATE tests SET topic=$2 WHERE id=$1", id, topic);
      break;
    case "rename":
      check(title && title.length <= 120);
      await sql("UPDATE tests SET title=$2 WHERE id=$1", id, title);
      break;
    case "settings":
      if (f.group_id)
        check(
          (
            await sql(
              "SELECT id FROM study_groups WHERE id=$1 AND teacher_id=$2",
              f.group_id,
              user.id,
            )
          ).length,
        );
      check(
        !f.due_at || Date.parse(f.due_at) > Date.now(),
        "Выберите будущую дату",
      );
      await sql(
        "UPDATE tests SET group_id=$2,due_at=$3,duration_minutes=$4 WHERE id=$1",
        id,
        f.group_id || null,
        f.due_at || null,
        f.duration_minutes || null,
      );
      break;
    case "publish":
      check(
        (
          await sql(
            "UPDATE tests SET published=true WHERE id=$1 AND (due_at IS NULL OR due_at>now()) AND EXISTS(SELECT 1 FROM questions WHERE test_id=$1) RETURNING id",
            id,
          )
        ).length,
        "Проверьте вопросы и срок сдачи",
      );
      break;
    case "delete":
      await sql(
        "DELETE FROM questions WHERE test_id=$1 AND id=$2",
        id,
        f.question_id,
      );
      break;
    case "add":
    case "edit": {
      const labels = f.option.map((x) => x.trim());
      check(
        f.prompt?.trim() &&
          labels.length === 3 &&
          labels.every(Boolean) &&
          new Set(labels).size === 3 &&
          ["0", "1", "2"].includes(f.correct),
        "Укажите вопрос и три разных ответа",
      );
      if (action === "add")
        await addQuestion(sql, id, f.prompt.trim(), labels, Number(f.correct));
      else {
        check(
          (
            await sql(
              "UPDATE questions SET prompt=$3 WHERE test_id=$1 AND id=$2 RETURNING id",
              id,
              f.question_id,
              f.prompt.trim(),
            )
          ).length,
        );
        await sql(
          "DELETE FROM answer_options WHERE question_id=$1",
          f.question_id,
        );
        await options(sql, f.question_id, labels, Number(f.correct));
      }
      break;
    }
    default:
      check(false);
  }
};
