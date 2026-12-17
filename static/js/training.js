// Предпросмотр и повтор ошибок выполняются без создания попытки.
if (page === "preview" || page === "practice") {
  const { escape } = createComponents({});
  const panel = document.querySelector("#training");
  const questions =
    page === "preview"
      ? [...test.questions]
      : workspace.review.filter((a) => !a.is_correct).map((a) => a.question);
  if (test?.shuffle) {
    for (let i = questions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [questions[i], questions[j]] = [questions[j], questions[i]];
    }
  }
  let index = 0,
    score = 0;
  function showQuestion() {
    if (index === questions.length) {
      panel.innerHTML = `<article class="card"><h2>Верно: ${score} из ${questions.length}</h2>
      <p>Оценка за упражнение: ${grade({ score, total: questions.length })}. Результат виден только здесь.</p>
      <button type="button">Повторить</button></article>`;
      panel.querySelector("button").onclick = () => {
        index = score = 0;
        showQuestion();
      };
      return;
    }
    const q = questions[index];
    panel.innerHTML = `<form data-local id="test-form">
      <section class="card"><strong>Вопрос ${index + 1} из ${questions.length}</strong><progress class="practice-progress" value="${index}" max="${questions.length}"></progress></section>
      <fieldset class="card"><legend>${escape(q.prompt)}</legend>
      ${q.options.map((o) => `<label class="choice"><input required type="radio" name="choice" value="${escape(o.id)}"> ${escape(o.label)}</label>`).join("")}</fieldset>
      <div role="status"></div><button>Ответить</button></form>`;
    const form = panel.querySelector("form");
    form.onsubmit = (event) => {
      event.preventDefault();
      if (form.querySelector("fieldset").disabled) {
        index++;
        showQuestion();
        return;
      }
      const correct = q.options.find((o) => o.correct);
      const success = form.elements.choice.value === correct.id;
      if (success) score++;
      form.querySelector("fieldset").disabled = true;
      form.querySelector("[role=status]").innerHTML =
        `<p class="notice">${success ? "Верно!" : "Правильный ответ — " + escape(correct.label)}</p>`;
      form.querySelector("button").textContent =
        index + 1 === questions.length ? "Итоги" : "Далее";
    };
  }
  showQuestion();
}
