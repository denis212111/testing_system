const questionEscape = createComponents({}).escape;
function attachments({ spec = {} }) {
  return (
    (spec.image
      ? `<img loading="lazy" class="question-picture" src="/api/media/${questionEscape(spec.image)}" alt="Иллюстрация к заданию">`
      : "") +
    (spec.formula
      ? `<div class="formula" data-formula>${questionEscape(spec.formula)}</div>`
      : "")
  );
}

let mathLoader;
async function typeset(root = document) {
  const formulas = root.querySelectorAll("[data-formula]");
  if (!formulas.length) return;
  mathLoader ??= new Promise((resolve) => {
    const js = document.createElement("script");
    js.src = "/static/katex/katex.min.js";
    js.onload = js.onerror = resolve;
    document.head.append(js);
  });
  await mathLoader;
  if (window.katex)
    for (const node of formulas) {
      if (!node.hasAttribute("data-formula")) continue;
      node.removeAttribute("data-formula");
      window.katex.render(node.textContent, node, {
        output: "mathml",
        throwOnError: false,
        trust: false,
        maxSize: 10,
        maxExpand: 200,
      });
    }
}

function questionFields(q) {
  const escape = questionEscape;
  const spec = q?.spec || {},
    kind = spec.kind || "single";
  const length = q?.options.length || 3;
  return `<section class="builder">
    <div class="settings-grid">
    <label>Тип задания<select name="kind">${Object.entries(Grading.kinds)
      .map(
        ([v, name]) =>
          `<option value="${v}" ${kind === v ? "selected" : ""}>${name}</option>`,
      )
      .join("")}</select></label>
    <label>Баллы<input type="number" min="1" max="100" name="points" required value="${spec.points || 1}"></label>
    <label>Сложность<select name="difficulty">${["Базовая", "Средняя", "Высокая"].map((s, i) => `<option value="${i + 1}" ${(spec.difficulty || 2) === i + 1 ? "selected" : ""}>${s}</option>`).join("")}</select></label>
    <label>Навык для карты знаний<input name="skill" maxlength="80" placeholder="По умолчанию — тема теста" value="${escape(spec.skill)}"></label></div>
    <label>Вопрос<textarea rows="2" name="prompt" maxlength="400" required>${escape(q?.prompt)}</textarea></label>
    <details class="question-media" ${spec.image || spec.formula ? "open" : ""}><summary>Иллюстрация и формула</summary>
    <label>Формула (LaTeX)<input name="formula" maxlength="400" placeholder="x^2 + y^2 = r^2" value="${escape(spec.formula)}"></label>
    <label>Изображение до 2 МБ<input type="file" accept="image/png,image/jpeg,image/webp"></label>
    <input type="hidden" name="image" value="${escape(spec.image)}">
    <div class="media-preview"></div><button type="button" class="secondary" data-remove-image>Убрать изображение</button></details>
    <div class="row"><b data-hint></b><label>Количество<select name="size">${Array.from({ length: 12 }, (_, i) => `<option ${length === i + 1 ? "selected" : ""}>${i + 1}</option>`).join("")}</select></label></div>
    <div class="option-rows">${Array.from({ length: 12 }, (_, i) => {
      const o = q?.options[i];
      return `<div class="option-row"><span>${i + 1}.</span>
        <input type="checkbox" name="correct" aria-label="Верный вариант ${i + 1}" value="${i}" ${o?.correct || (!q && !i) ? "checked" : ""}>
        <input name="option" aria-label="Вариант ${i + 1}" placeholder="Вариант ${i + 1}" maxlength="160" required value="${escape(o?.label)}">
        <input name="pair" aria-label="Пара ${i + 1}" placeholder="Соответствие" maxlength="160" required value="${escape(spec.pairs?.[i])}">
      </div>`;
    }).join("")}</div>
    <label>Пояснение к решению<textarea name="explanation" maxlength="1000" rows="2" placeholder="Будет видно в разборе">${escape(spec.explanation)}</textarea></label>
  </section>`;
}

function answerInputs(q, value) {
  const escape = questionEscape;
  const kind = Grading.kind(q);
  if (kind === "text" || kind === "essay")
    return `<label>Ваш ответ<textarea name="response" rows="${kind === "text" ? 1 : 6}" maxlength="${kind === "text" ? 160 : 3000}">${escape(value)}</textarea></label>`;
  if (kind === "match" || kind === "order") {
    const labels =
      kind === "match"
        ? q.spec.choices || [...q.spec.pairs].sort()
        : q.options.map((o) => o.label).sort();
    return (
      `<p>Используйте каждый вариант один раз.</p>` +
      q.options
        .map(
          (
            o,
            i,
          ) => `<label class="pair-answer">${kind === "match" ? escape(o.label) : "Позиция " + (i + 1)}
      <select name="response"><option value="">Выберите…</option>${labels.map((s) => `<option value="${escape(s)}" ${value?.[i] === s ? "selected" : ""}>${escape(s)}</option>`).join("")}</select></label>`,
        )
        .join("")
    );
  }
  return (
    (kind === "multi" ? "<p>Отметьте все верные варианты.</p>" : "") +
    q.options
      .map(
        (o) =>
          `<label class="choice"><input type="${kind === "multi" ? "checkbox" : "radio"}" name="response" value="${o.id}" ${[value].flat().includes(o.id) ? "checked" : ""}>${escape(o.label)}</label>`,
      )
      .join("")
  );
}
function readResponse(form, q) {
  const values = new FormData(form).getAll("response");
  if (!values.some((v) => v.trim())) return null;
  return ["multi", "order", "match"].includes(Grading.kind(q))
    ? values
    : values[0];
}
function incomplete(q, value) {
  return (
    value == null ||
    (["match", "order"].includes(Grading.kind(q)) &&
      (value.includes("") || new Set(value).size !== value.length))
  );
}
function questionStats(q, rows) {
  const recorded = rows.filter(
    (a) =>
      !a.pending && (!a.question_order || a.question_order.includes(+q.id)),
  );
  const correct = recorded.filter((a) =>
    a.awards[q.id] != null
      ? a.awards[q.id] === Grading.points(q)
      : Grading.correct(q, a.answers[q.id]),
  ).length;
  const skipped = recorded.filter((a) => a.answers[q.id] == null).length;
  return {
    prompt: q.prompt,
    recorded: recorded.length,
    correct,
    skipped,
    wrong: recorded.length - correct - skipped,
  };
}
function storedSolution(q) {
  const options = q.labels.map((label, i) => ({
    label,
    id: String(i),
    correct: (q.spec?.keys || [q.correct]).includes(i),
  }));
  const item = { spec: q.spec, options };
  return Grading.label(item, Grading.solution(item)) || "Ручная проверка";
}
