// Предпросмотр и повтор ошибок не создают попыток.
if (page === "preview" || page === "practice") {
  const { escape } = createComponents({});
  const panel = document.querySelector("#training");
  const source =
    page === "preview"
      ? test.questions
      : workspace.review
          .filter((a) => !a.is_correct && Grading.kind(a.question) !== "essay")
          .map((a) => a.question);
  const rules = page === "preview" ? test.rules : {};
  const length = Math.min(rules.sample || source.length, source.length);
  let pool, score, total;
  function reset() {
    pool = [...source];
    score = total = 0;
    if (rules.sample || rules.adaptive || test?.shuffle) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
    }
    show();
  }
  function show(previous, success) {
    const index = source.length - pool.length;
    if (index === length) {
      panel.innerHTML = `<article class="card"><h2>Автоматическая проверка</h2>
      <p>${total ? `Баллы ${score} из ${total} · Оценка ${grade({ score, total, scale: rules.scale })}` : "Нет заданий с автоматической проверкой"}. Результат виден только здесь.</p>
      <button type="button">Повторить</button></article>`;
      panel.querySelector("button").onclick = reset;
      return;
    }
    const q = rules.adaptive ? Grading.next(pool, previous, success) : pool[0];
    pool.splice(pool.indexOf(q), 1);
    panel.innerHTML = `<form data-local id="test-form"><section class="card">
      <strong>Вопрос ${index + 1} из ${length} · Баллы ${Grading.points(q)}</strong>
      <progress class="practice-progress" value="${index}" max="${length}"></progress>
      <h2>${escape(q.prompt)}</h2>${attachments(q)}
      <fieldset class="answer-area">${answerInputs(q)}</fieldset>
      <div role="status"></div><button>Ответить</button></section></form>`;
    typeset(panel);
    const form = panel.querySelector("form");
    const result = form.querySelector("[role=status]");
    let ok;
    form.onsubmit = (event) => {
      event.preventDefault();
      if (form.querySelector("fieldset").disabled) return show(q, ok);
      const value = readResponse(form, q);
      if (incomplete(q, value)) {
        result.textContent = "Заполните ответ полностью.";
        return;
      }
      ok = Grading.correct(q, value);
      const manual = Grading.kind(q) === "essay";
      if (!manual) total += Grading.points(q);
      if (ok) score += Grading.points(q);
      form.querySelector("fieldset").disabled = true;
      result.textContent =
        (manual
          ? "Оценит преподаватель"
          : ok
            ? "Верно!"
            : "Правильный ответ — " + Grading.label(q, Grading.solution(q))) +
        " " +
        (q.spec.explanation || "");
      form.querySelector("button").textContent =
        index + 1 === length ? "Итоги" : "Далее";
    };
  }
  reset();
}
