const G = require("../static/js/grading");

function check(ok, message = "Действие недоступно") {
  if (!ok) throw Object.assign(Error(message), { status: 400 });
}

async function loadQuestions(sql, tests, questionId = null) {
  if (!tests.length) return [];
  return sql(
    `SELECT q.id::text,q.test_id::text,q.prompt,q.spec,
    coalesce(json_agg(json_build_object('id',o.id::text,'label',o.label,'correct',o.correct) ORDER BY o.id)
      FILTER(WHERE o.id IS NOT NULL),'[]') options
    FROM questions q LEFT JOIN answer_options o ON o.question_id=q.id
    WHERE q.test_id=ANY($1::int[]) AND ($2::text IS NULL OR q.id::text=$2) GROUP BY q.id ORDER BY q.id`,
    tests,
    questionId,
  );
}

// В заданиях на порядок даже последовательные id вариантов выдали бы ключ.
function publicQuestion(q) {
  const { kind = "single", formula, image, pairs } = q.spec;
  const spec = { kind, formula, image, points: G.points(q) };
  let options = q.options.map(({ id, label }) => ({ id, label }));
  if (kind === "text") options = [];
  if (kind === "match") spec.choices = [...pairs].sort();
  if (kind === "order")
    options = options
      .map(({ label }) => ({ label }))
      .sort(
        (a, b) =>
          a.label.localeCompare(b.label, "ru") || (a.label < b.label ? -1 : 1),
      );
  return { id: q.id, prompt: q.prompt, test_id: q.test_id, spec, options };
}

function validateResponse(q, value, partial = false) {
  const kind = G.kind(q);
  const known = (id) => q.options.some((o) => o.id === id);
  if (kind === "single")
    check(known(value), "Выберите один из предложенных вариантов");
  else if (kind === "multi")
    check(
      Array.isArray(value) &&
        value.length &&
        value.every(known) &&
        new Set(value).size === value.length,
      "Проверьте выбранные ответы",
    );
  else if (kind === "essay" || kind === "text")
    check(
      typeof value === "string" &&
        value.trim() &&
        value.length <= (kind === "essay" ? 3000 : 160) &&
        !value.includes("\0"),
      "Проверьте текст ответа",
    );
  else {
    const choices = G.solution(q);
    check(
      Array.isArray(value) &&
        value.length === choices.length &&
        value.every((s) => choices.includes(s) || (partial && s === "")),
      "Заполните все позиции",
    );
    if (!partial)
      check(
        new Set(value).size === value.length,
        "Используйте каждый вариант один раз",
      );
  }
}

function ordered(questions, order) {
  if (!order) return questions;
  const lookup = new Map(questions.map((q) => [+q.id, q]));
  return order.map((id) => lookup.get(id)).filter(Boolean);
}
function shuffled(questions) {
  const pool = [...questions];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}
function variant(questions, rules, shuffle) {
  const pool =
    shuffle || rules.sample || rules.adaptive ? shuffled(questions) : questions;
  if (rules.adaptive)
    pool.unshift(...pool.splice(pool.indexOf(G.next(pool)), 1));
  return pool.slice(0, rules.sample || pool.length).map((q) => +q.id);
}
module.exports = {
  loadQuestions,
  publicQuestion,
  validateResponse,
  ordered,
  variant,
  shuffled,
  check,
};
