const { check } = require("./runs");
const { addQuestion } = require("./db");

const G = require("../static/js/grading");
async function validateQuestion(sql, teacher, row, prefix = "") {
  const valid = (ok, msg) => check(ok, prefix + msg);
  const kind = row?.kind ?? "single";
  valid(
    Object.hasOwn(G.kinds, kind) && typeof kind === "string",
    "Укажите тип вопроса",
  );
  const prompt = String(row.prompt ?? "").trim();
  valid(prompt && prompt.length <= 400, "Укажите вопрос до 400 символов");
  const spec = {
    kind,
    points: Number(row.points ?? 1),
    difficulty: Number(row.difficulty ?? 2),
  };
  valid(
    Number.isInteger(spec.points) && spec.points >= 1 && spec.points <= 100,
    "Баллы от 1 до 100",
  );
  valid([1, 2, 3].includes(spec.difficulty), "Выберите сложность");
  for (const [field, max] of Object.entries({
    skill: 80,
    formula: 400,
    explanation: 1000,
  })) {
    const s = String(row[field] ?? "").trim();
    valid(s.length <= max, "Слишком длинное поле вопроса");
    if (s) spec[field] = s;
  }
  if (row.image) {
    valid(
      (
        await sql(
          "SELECT id FROM question_media WHERE id::text=$1 AND teacher_id=$2",
          row.image,
          teacher,
        )
      ).length,
      "Изображение недоступно",
    );
    spec.image = row.image;
  }
  if (kind === "essay") return [prompt, [], -1, spec];
  const list = (values) => {
    valid(
      Array.isArray(values) &&
        values.length >= (kind === "text" ? 1 : 2) &&
        values.length <= 12,
      "Проверьте количество вариантов (до 12)",
    );
    const items = values.map((v) => String(v).trim());
    valid(
      items.every((v) => v && v.length <= 160) &&
        new Set(items.map(G.clean)).size === items.length,
      "Укажите разные непустые варианты до 160 символов",
    );
    return items;
  };
  const labels = list(row.option);
  if (kind === "match") {
    spec.pairs = list(row.pair);
    valid(
      spec.pairs.length === labels.length,
      "Для каждого элемента нужна пара",
    );
  }
  let correct = -1;
  if (["multi", "single"].includes(kind)) {
    const keys = [row.correct].flat();
    valid(
      keys.every(
        (k) => /^([0-9]|1[01])$/.test(k) && Number(k) < labels.length,
      ) && new Set(keys.map(Number)).size === keys.length,
      "Проверьте номера ответов",
    );
    valid(
      kind === "single" ? keys.length === 1 : keys.length >= 2,
      "Отметьте верные варианты (для множественного выбора минимум два)",
    );
    correct = Number(keys[0]);
    if (kind === "multi") spec.keys = keys.map(Number);
  }
  return [prompt, labels, correct, spec];
}

async function copyQuestions(sql, teacher, destination, source, ids) {
  const questions = await sql(
    `SELECT q.id,q.prompt,q.spec,coalesce(array_agg(o.label ORDER BY o.id) FILTER(WHERE o.id IS NOT NULL),'{}') labels,
    coalesce(array_position(array_agg(o.correct ORDER BY o.id),true)-1,-1) correct
    FROM questions q JOIN tests t ON t.id=q.test_id LEFT JOIN answer_options o ON o.question_id=q.id
    WHERE t.teacher_id=$1 AND (($2::int IS NOT NULL AND t.id=$2) OR q.id=ANY($3::int[]))
    GROUP BY q.id ORDER BY q.id`,
    teacher,
    source,
    ids,
  );
  if (ids) check(questions.length === ids.length);
  for (const q of questions) {
    if (destination)
      await addQuestion(
        sql,
        destination,
        q.prompt,
        q.labels,
        q.correct,
        q.spec,
      );
    else
      await sql(
        "INSERT INTO question_bank(teacher_id,prompt,labels,correct,spec) VALUES($1,$2,$3,$4,$5)",
        teacher,
        q.prompt,
        q.labels,
        q.correct,
        q.spec,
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
    await addQuestion(sql, destination, q.prompt, q.labels, q.correct, q.spec);
}
module.exports = { validateQuestion, copyQuestions, fromBank };
