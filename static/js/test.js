if (page === "take") mountAttempt();

function mountAttempt() {
  const { escape } = createComponents({});
  const form = document.querySelector("#test-form");
  const area = form.querySelector("[data-stage]");
  const nav = form.querySelector("[data-steps]");
  const status = form.querySelector("#save-status");
  const timer = form.querySelector("#test-timer");
  const progress = form.querySelector("progress");
  const summary = form.querySelector("[data-count]");
  const adaptive = test.rules.adaptive;
  const questions = test.questions;
  const answers = run.answers;
  const flags = new Set(run.flags.map(String));
  const pending = new Map();
  const base = { test_id: test.id, attempt_no: run.attempt_no };
  const key = ["zachet.run", user.id, test.id, run.attempt_no].join(".");
  let index = Math.max(
    0,
    questions.findIndex((q) => incomplete(q, answers[q.id])),
  );
  let revision = run.revision,
    busy = false,
    writing,
    delay;
  const count = () =>
    adaptive
      ? Object.keys(answers).length
      : questions.filter((q) => !incomplete(q, answers[q.id])).length;
  function showResult(result) {
    pending.clear();
    remember();
    location.replace(url_for("result", result));
  }
  function remember() {
    try {
      if (!pending.size) sessionStorage.removeItem(key);
      else
        sessionStorage.setItem(
          key,
          JSON.stringify({ revision, entries: [...pending] }),
        );
    } catch {}
  }
  // Одна последовательная очередь, последняя правка вопроса заменяет предыдущую.
  async function send() {
    while (pending.size) {
      const [id, change] = pending.entries().next().value;
      status.textContent = "Сохраняем…";
      const result = await api("save_progress", {
        ...base,
        ...change,
        revision,
      });
      if (result.attempt_id) return showResult(result);
      revision = result.revision;
      if (pending.get(id) === change) pending.delete(id);
      remember();
    }
    status.textContent = "Все изменения сохранены";
  }
  function flush() {
    clearTimeout(delay);
    if (!writing && pending.size)
      writing = send()
        .catch((error) => {
          status.textContent =
            navigator.onLine && error.message !== "Failed to fetch"
              ? error.message
              : "Нет связи. Изменения ожидают отправки в этой вкладке.";
        })
        .finally(() => {
          writing = null;
          form.querySelector("[data-retry]").hidden = !pending.size;
        });
    return writing;
  }
  function change(q, value) {
    const changedStatus = incomplete(q, answers[q.id]) !== incomplete(q, value);
    if (value === null) delete answers[q.id];
    else answers[q.id] = value;
    pending.set(q.id, { question_id: q.id, value, flag: flags.has(q.id) });
    remember();
    if (changedStatus) update();
    status.textContent = "Есть несохранённые изменения";
    clearTimeout(delay);
    delay = setTimeout(flush, 250);
  }
  function update() {
    const n = count();
    progress.value = n;
    summary.textContent = `${adaptive ? "Подтверждено" : "Заполнено"} ${n} из ${test.question_count}`;
    if (!adaptive)
      nav.innerHTML = questions
        .map((q, i) => {
          const flagged = flags.has(q.id),
            done = !incomplete(q, answers[q.id]);
          return `<button type="button" class="step ${done ? "done" : ""}" data-index="${i}" aria-label="Вопрос ${i + 1}${done ? ", заполнен" : ""}${flagged ? ", отмечен" : ""}" ${i === index ? 'aria-current="step"' : ""}>${i + 1}${flagged ? " ⚑" : ""}</button>`;
        })
        .join("");
  }
  function draw() {
    const q = questions[index];
    update();
    if (!q) {
      const missing = questions.length - count();
      area.innerHTML = `<section class="card"><h2 tabindex="-1">Проверьте ответы</h2>
      <p>Не заполнено полностью — ${missing}. Отмечено флажком — ${flags.size}. За пропуски и неполные ответы начисляется 0 баллов.</p>
      ${questions.map((item, i) => `<button type="button" class="check-line" data-index="${i}"><strong>${flags.has(item.id) ? "⚑ " : ""}${i + 1}. ${escape(item.prompt)}</strong><span>${escape(Grading.label(item, answers[item.id]) || "Пропущено")}</span></button>`).join("")}</section>
      <div class="row"><button type="button" class="secondary" data-index="${questions.length - 1}">Назад</button><button type="button" data-do="submit">Сдать тест</button></div>`;
      return;
    }
    const pos = adaptive ? count() : index;
    area.innerHTML = `<section class="card attempt-card">
    <div class="row"><span class="pill">Вопрос ${pos + 1} из ${test.question_count}</span>
      <small>${Grading.kinds[Grading.kind(q)]} · Баллы ${Grading.points(q)}</small></div>
    <h2 tabindex="-1" id="question-title">${escape(q.prompt)}</h2>${attachments(q)}
    <div class="answer-area" role="group" aria-labelledby="question-title">${answerInputs(q, answers[q.id])}</div>
    ${adaptive ? "" : `<div class="row"><button class="secondary" type="button" data-do="flag" aria-pressed="${flags.has(q.id)}">⚑ ${flags.has(q.id) ? "Снять флажок" : "Отметить"}</button><button type="button" class="secondary" data-do="clear">Очистить</button></div>`}</section>
    <div class="row attempt-actions">${
      adaptive
        ? `<button type="button" data-do="advance">${pos + 1 === test.question_count ? "Подтвердить и сдать" : "Подтвердить ответ"}</button>`
        : `
      <button type="button" class="secondary" data-index="${index - 1}" ${index === 0 ? "disabled" : ""}>Назад</button>
      ${index + 1 < questions.length ? `<button type="button" class="secondary" data-index="${questions.length}">К проверке</button>` : ""}
      <button type="button" data-index="${index + 1}">${index + 1 === questions.length ? "Проверить ответы" : "Далее →"}</button>`
    }</div>`;
    typeset(area);
  }
  form.onsubmit = (e) => e.preventDefault();
  form.oninput = () => {
    if (!busy && !adaptive && questions[index])
      change(questions[index], readResponse(form, questions[index]));
  };
  form.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button || busy) return;
    const action = button.dataset.do;
    const q = questions[index];
    if (button.hasAttribute("data-index")) {
      flush();
      index = +button.dataset.index;
      draw();
      area.querySelector("h2").focus();
      return;
    }
    if (action === "flag") {
      if (flags.has(q.id)) flags.delete(q.id);
      else flags.add(q.id);
      change(q, answers[q.id] ?? null);
      draw();
      return;
    }
    if (action === "clear") {
      change(q, null);
      draw();
      return;
    }
    if (button.hasAttribute("data-retry")) {
      flush();
      return;
    }
    if (!["submit", "advance"].includes(action)) return;
    const value = adaptive ? readResponse(form, q) : null;
    if (adaptive && incomplete(q, value)) {
      status.textContent = "Заполните ответ полностью.";
      return;
    }
    busy = true;
    button.disabled = true;
    area
      .querySelectorAll("input,textarea,select")
      .forEach((i) => (i.disabled = true));
    try {
      await flush();
      if (pending.size) return;
      status.textContent = "Отправляем…";
      const result = await api(
        action,
        adaptive
          ? { ...base, question_id: q.id, value }
          : { ...base, revision },
      );
      if (result.attempt_id) return showResult(result);
      answers[q.id] = value;
      questions[0] = result.question;
      status.textContent = "Ответ принят";
      draw();
      area.querySelector("h2").focus();
    } catch (error) {
      status.textContent =
        error.message + " Проверьте соединение и повторите отправку.";
    } finally {
      busy = false;
      button.disabled = false;
      area
        .querySelectorAll("input,textarea,select")
        .forEach((i) => (i.disabled = false));
    }
  });
  if (!adaptive) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(key));
      if (cached?.revision === revision)
        for (const [id, item] of cached.entries) {
          const q = questions.find((q) => q.id === id);
          if (!q) continue;
          if (item.flag) flags.add(id);
          else flags.delete(id);
          change(q, item.value);
        }
    } catch {}
    window.addEventListener("online", flush);
    window.addEventListener("beforeunload", (e) => {
      if (pending.size) {
        e.preventDefault();
        e.returnValue = true;
      }
    });
  }
  draw();
  if (timer) {
    function tick() {
      const left = Math.max(0, Math.ceil((run.end - Date.now()) / 1000));
      timer.value =
        Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
      timer.parentElement.classList.toggle("mistake", left <= 60);
      if (!left) {
        pending.clear();
        remember();
        location.replace(
          url_for("take_test", { test_id: test.id, expired: run.attempt_no }),
        );
      } else setTimeout(tick, 500);
    }
    tick();
  }
}
