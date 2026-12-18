const { settings, extend, assess } = require("./policies");
const { snapshot, restoreVersion } = require("./history");
const { saveDraft, clearDraft } = require("./drafts");
const { validateQuestion, copyQuestions, fromBank } = require("./questions");
const { check } = require("./runs");
const { addQuestion, options } = require("./db");
module.exports = async function teacherAction(sql, user, action, f) {
  if (action === "draft") return saveDraft(sql, user, f);
  const result = await applyAction(sql, user, action, f);
  await clearDraft(sql, user, action, f);
  return result;
};
async function applyAction(sql, user, action, f) {
  const title = f.title?.trim(),
    topic = f.topic?.trim();
  check(!topic || topic.length <= 60);
  if (action === "assess") return assess(sql, user, f);
  if (action === "media") {
    check(
      typeof f.image === "string" &&
        f.image.startsWith("data:image/jpeg;base64,/9j/") &&
        f.image.length < 350000,
      "Используйте изображение меньшего размера",
    );
    const [image] = await sql(
      "INSERT INTO question_media(teacher_id,image) VALUES($1,$2) RETURNING id",
      user.id,
      Buffer.from(f.image.split(",")[1], "base64"),
    );
    return { image: image.id };
  }
  if (action === "feedback") {
    check(typeof f.feedback === "string" && f.feedback.length <= 1000);
    check(
      (
        await sql(
          `UPDATE attempts a SET feedback=$3,feedback_at=clock_timestamp()
      FROM tests t WHERE t.id=a.test_id AND t.teacher_id=$1 AND a.id=$2 RETURNING a.id`,
          user.id,
          f.attempt_id,
          f.feedback.trim(),
        )
      ).length,
    );
    return;
  }
  if (action === "rotate") {
    check(
      (
        await sql(
          "UPDATE study_groups SET invite_code=DEFAULT WHERE id=$1 AND teacher_id=$2 RETURNING id",
          f.group_id,
          user.id,
        )
      ).length,
    );
    return;
  }
  if (action === "save_bank")
    return copyQuestions(sql, user.id, null, null, [f.question_id]);
  if (action === "delete_bank") {
    check(
      (
        await sql(
          "DELETE FROM question_bank WHERE teacher_id=$1 AND id=$2 RETURNING id",
          user.id,
          f.id,
        )
      ).length,
    );
    return;
  }
  if (action === "create") {
    check(f.name?.trim() && f.name.length <= 80);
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
  check(test);
  if (action === "extend") return extend(sql, test, f);
  if (action === "version") return restoreVersion(sql, test, f.version_id);
  if (action === "copy") {
    const [draft] = await sql(
      `INSERT INTO tests(teacher_id,title,topic,folder,group_id,duration_minutes,shuffle,max_attempts,rules)
      SELECT teacher_id,left('Копия · '||title,120),topic,folder,group_id,duration_minutes,shuffle,max_attempts,rules
      FROM tests WHERE id=$1 RETURNING id`,
      test.id,
    );
    await sql(
      "INSERT INTO test_groups SELECT $1,group_id FROM test_groups WHERE test_id=$2",
      draft.id,
      test.id,
    );
    await copyQuestions(sql, user.id, draft.id, test.id, null);
    return { test_id: draft.id };
  }
  await snapshot(sql, test.id, action);
  if (action === "folder") {
    check(typeof f.folder === "string" && f.folder.length <= 80);
    await sql(
      "UPDATE tests SET folder=$2 WHERE id=$1",
      test.id,
      f.folder.trim(),
    );
    return;
  }
  if (action === "archive" || action === "restore") {
    await sql(
      "UPDATE tests SET archived=$2 WHERE id=$1",
      test.id,
      action === "archive",
    );
    return;
  }
  check(!test.archived && (!test.published || action === "topic"));
  const id = test.id;
  switch (action) {
    case "import": {
      check(
        Array.isArray(f.rows) && f.rows.length && f.rows.length <= 100,
        "За раз можно загрузить от 1 до 100 вопросов",
      );
      for (const [i, row] of f.rows.entries())
        await addQuestion(
          sql,
          id,
          ...(await validateQuestion(
            sql,
            user.id,
            row,
            "Строка " + (i + 2) + ". ",
          )),
        );
      break;
    }
    case "from_bank":
      return fromBank(sql, user.id, id, f);
    case "topic":
      await sql("UPDATE tests SET topic=$2 WHERE id=$1", id, topic);
      break;
    case "rename":
      check(title && title.length <= 120);
      await sql("UPDATE tests SET title=$2 WHERE id=$1", id, title);
      break;
    case "settings":
      return settings(sql, test, f);
    case "publish": {
      const [{ count, essays, levels }] = await sql(
        `SELECT count(*)::int count,bool_or(spec->>'kind'='essay') essays,count(DISTINCT coalesce(spec->>'difficulty','2'))::int levels FROM questions WHERE test_id=$1`,
        id,
      );
      check(
        count && count >= (test.rules.sample || 0),
        "Добавьте достаточно вопросов для выбранного размера варианта",
      );
      if (test.rules.adaptive)
        check(
          !essays && levels >= 2 && test.rules.sample !== 1,
          "Для адаптивного теста нужны минимум два уровня сложности, минимум два вопроса в варианте и только автоматическая проверка",
        );
      check(
        (
          await sql(
            "UPDATE tests SET published=true,published_at=greatest(now(),opens_at) WHERE id=$1 AND (due_at IS NULL OR due_at>now()) AND EXISTS(SELECT 1 FROM questions WHERE test_id=$1) RETURNING id",
            id,
          )
        ).length,
        "Проверьте вопросы и срок сдачи",
      );
      break;
    }
    case "delete":
      await sql(
        "DELETE FROM questions WHERE test_id=$1 AND id=$2",
        id,
        f.question_id,
      );
      break;
    case "add":
    case "edit": {
      const [prompt, labels, correct, spec] = await validateQuestion(
        sql,
        user.id,
        f,
      );
      if (action === "add")
        await addQuestion(sql, id, prompt, labels, correct, spec);
      else {
        check(
          (
            await sql(
              "UPDATE questions SET prompt=$3,spec=$4 WHERE test_id=$1 AND id=$2 RETURNING id",
              id,
              f.question_id,
              prompt,
              spec,
            )
          ).length,
        );
        await sql(
          "DELETE FROM answer_options WHERE question_id=$1",
          f.question_id,
        );
        await options(sql, f.question_id, labels, spec.keys || correct);
      }
      break;
    }
    default:
      check(false);
  }
}
