const { check } = require("./runs");
const { addQuestion } = require("./db");

function validateQuestion(row, prefix = "") {
  const prompt = String(row?.prompt ?? "").trim();
  const labels = Array.isArray(row?.option)
    ? row.option.map((x) => String(x).trim())
    : [];
  check(
    prompt &&
      prompt.length <= 400 &&
      labels.length === 3 &&
      labels.every((x) => x && x.length <= 160) &&
      new Set(labels).size === 3 &&
      ["0", "1", "2"].includes(row.correct),
    prefix +
      "Укажите вопрос до 400 символов, три разных ответа до 160 символов и номер верного варианта.",
  );
  return [prompt, labels, Number(row.correct)];
}

async function copyQuestions(sql, teacher, destination, source, ids) {
  const questions = await sql(
    `SELECT q.id,q.prompt,array_agg(o.label ORDER BY o.id) labels,
    array_position(array_agg(o.correct ORDER BY o.id),true)-1 correct
    FROM questions q JOIN tests t ON t.id=q.test_id JOIN answer_options o ON o.question_id=q.id
    WHERE t.teacher_id=$1 AND (($2::int IS NOT NULL AND t.id=$2) OR q.id=ANY($3::int[]))
    GROUP BY q.id ORDER BY q.id`,
    teacher,
    source,
    ids,
  );
  if (ids) check(questions.length === ids.length);
  for (const q of questions) {
    if (destination)
      await addQuestion(sql, destination, q.prompt, q.labels, q.correct);
    else
      await sql(
        "INSERT INTO question_bank(teacher_id,prompt,labels,correct) VALUES($1,$2,$3,$4)",
        teacher,
        q.prompt,
        q.labels,
        q.correct,
      );
  }
}
async function fromBank(sql, teacher, destination, f) {
  const ids = f.questions || [],
    saved = f.saved || [];
  check(
    Array.isArray(ids) &&
      Array.isArray(saved) &&
      ids.length + saved.length > 0 &&
      ids.length + saved.length <= 100,
    "Выберите от 1 до 100 вопросов",
  );
  await copyQuestions(sql, teacher, destination, null, ids);
  const rows = await sql(
    "SELECT * FROM question_bank WHERE teacher_id=$1 AND id=ANY($2::int[]) ORDER BY id",
    teacher,
    saved,
  );
  check(rows.length === saved.length);
  for (const q of rows)
    await addQuestion(sql, destination, q.prompt, q.labels, q.correct);
}
module.exports = { validateQuestion, copyQuestions, fromBank };
