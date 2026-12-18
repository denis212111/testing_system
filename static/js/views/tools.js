function renderTools(data, ui) {
  const { page, groups, all, bank, test, attempt, review } = data;
  const { escape } = ui;
  switch (page) {
    case "knowledge":
      return knowledgeMap(ui);
    case "settings":
      return `<section class="card fields"><h2>Оформление на этом устройстве</h2>
      <div class="settings-grid">
        <label>Тема<select id="theme-choice"><option value="light">Светлая</option><option value="dark">Тёмная</option></select></label>
        <label>Размер текста<select id="font-choice"><option value="normal">Обычный</option><option value="large">Крупный</option></select></label>
        <label>Вид каталога<select id="layout-choice"><option value="grid">Карточки</option><option value="list">Список</option></select></label>
      </div>
      <label class="inline-field"><input type="checkbox" id="motion-choice"> Уменьшить движение</label>
      </section>
      <section class="card"><div class="row"><h2>Доступ к аккаунту</h2><a href="?page=account_profile#password">Сменить пароль</a></div>
      <p>Сохраните одноразовый резервный код в безопасном месте. Он позволит задать новый пароль по ссылке «Забыли пароль?» при входе.</p>
      <p>При выпуске нового кода или смене пароля старый код перестаёт действовать.</p>
      <form class="fields" id="issue-code" method="post">
      <label>Текущий пароль<input name="current_password" type="password" maxlength="128" required autocomplete="current-password"></label>
      <button>Создать резервный код</button>
      <output id="recovery-output" aria-live="polite"></output></form></section>`;
    case "join":
      return `<form class="card fields" id="join-group" method="post">
        <h2>Вступить в группу</h2><label>Код от преподавателя<input name="code" value="${escape(params.get("code"))}" maxlength="20" placeholder="Например, 2B51C33AD0" required autocomplete="off"></label>
        <button>Вступить</button>
        </form>${groups.map((g) => `<article class="card row" id="group-${g.id}"><h2>${escape(g.name)}</h2><span class="pill">Тестов: ${all.filter((t) => (g.id ? t.group_ids.includes(g.id) : !t.group_id)).length}</span></article>`).join("")}`;
    case "preview":
    case "practice": {
      const preview = page === "preview";
      const back = preview
        ? "edit_test&amp;test_id=" + test.id
        : "result&amp;attempt_id=" + attempt.id;
      const questions = preview
        ? test.questions
        : review.filter(
            (a) => !a.is_correct && Grading.kind(a.question) !== "essay",
          );
      return `<div class="card"><div class="row"><h2>${escape(preview ? test.title : attempt.title)}</h2>
      <a href="?page=${back}">${preview ? "К редактору" : "К результату"}</a></div>
      <p>Вопросов: ${preview ? Math.min(test.rules.sample || questions.length, questions.length) : questions.length}. Без таймера и записи оценки в ведомость.</p></div>
      <section id="training" aria-live="polite"></section>`;
    }
    case "calendar":
      return '<div id="planner"></div>';

    case "bank":
      return questionBank(all, bank, test, ui);
    default:
      return "";
  }
}

function questionBank(all, bank, test, { escape }) {
  const drafts = all.filter((t) => !t.published && !t.archived);
  function item(id, name, prompt, source, answer) {
    return `<article class="bank-row">
      <label><input type="checkbox" name="${name}" value="${id}">
      <span><small>${escape(source)}</small><strong>${escape(prompt)}</strong>Ответ: ${escape(answer)}</span></label>
      ${name === "saved" ? `<button type="button" class="quiet-danger" data-task="delete_bank" data-id="${id}">Удалить</button>` : ""}</article>`;
  }
  const saved = bank.map((q) =>
    item(q.id, "saved", q.prompt, "Сохранённые", storedSolution(q)),
  );
  const source = all.flatMap((t) =>
    t.questions.map((q) =>
      item(
        q.id,
        "questions",
        q.prompt,
        t.title,
        Grading.label(q, Grading.solution(q)) || "Ручная проверка",
      ),
    ),
  );
  return `<form class="card fields" id="bank-form" method="post">
  <p>Копируйте вопросы из своих тестов. Сохранённые в банке копии останутся здесь, даже если исходный вопрос изменится.</p>
  ${
    drafts.length
      ? `<div class="row">
    <label>Добавить в черновик<select name="test_id">${drafts.map((t) => `<option value="${t.id}" ${test?.id === t.id ? "selected" : ""}>${escape(t.title)}</option>`).join("")}</select></label>
    <button id="bank-add" disabled>Добавить выбранные</button></div>`
      : '<a href="?page=teacher#new-test">Создать черновик для добавления вопросов</a>'
  }
  <label>Поиск по банку<input type="search" id="bank-search" placeholder="Вопрос, ответ или название теста"></label>
  <div id="bank-list">${[...saved, ...source].join("")}<p id="bank-empty" hidden>Подходящих вопросов нет.</p></div></form>`;
}

function groupAnalytics(all, groups, { escape, meter }) {
  const sets = [...groups, { id: null, name: "Без группы" }];
  const rows = sets
    .map((g) => {
      const tests = all.filter(
        (t) => t.published && (g.id ? t.group_ids.includes(g.id) : !t.group_id),
      );
      const results = tests
        .flatMap(attemptsFor)
        .filter((a) => !a.pending && (!g.id || g.members.includes(a.student)));
      const average = results.length
        ? Math.round(
            (results.reduce((sum, a) => sum + (100 * a.score) / a.total, 0) /
              results.length) *
              10,
          ) / 10
        : null;
      return {
        ...g,
        average,
        count: results.length,
        students: new Set(results.map((a) => a.student)).size,
        tests: tests.length,
      };
    })
    .sort((a, b) => (b.average ?? -1) - (a.average ?? -1));
  return `<section class="card"><h2>Средний результат по группам</h2>
  <p>Каждая завершённая попытка имеет одинаковый вес. Учитываются и архивные тесты. Общие тесты показаны отдельно.</p>
  ${rows
    .map(
      (g) => `<article class="question-stat">
    <div class="row"><a href="?page=reports&amp;group=${g.id || "ungrouped"}">${escape(g.name)}</a>
    <strong>${g.average === null ? "Нет результатов" : g.average.toLocaleString("ru") + "%"}</strong></div>
    ${meter(g.average ?? 0, 100, g.name)}
    <small>Тестов: ${g.tests} · Участников: ${g.students} · Попыток: ${g.count}</small></article>`,
    )
    .join("")}
  </section>`;
}
function knowledgeMap({ escape }) {
  const rows = db.knowledge;
  if (!rows.length)
    return emptyPanel(
      "Карта появится после проверки теста и открытия разбора. Сначала завершите все попытки или дождитесь срока сдачи.",
    );
  return `<section class="card"><h2>Навыки по проверенным работам</h2><p>Доля набранных баллов по всем попыткам с открытым разбором. Сначала показаны темы с наименьшим результатом.</p></section>
  <div class="skill-map">${rows
    .map(
      (
        r,
      ) => `<article class="card"><div class="row"><h3>${escape(r.skill)}</h3><b>${pretty(percent(r), "%")}</b></div>
    <progress max="${r.total}" value="${r.score}" aria-label="${escape(r.skill)}"></progress>
    <p>Баллы ${r.score} из ${r.total} · Заданий ${r.questions}</p>
    ${r.retry ? `<a href="?page=result&amp;attempt_id=${r.retry}">Разобрать ошибки →</a>` : '<span class="pill success">Без ошибок</span>'}</article>`,
    )
    .join("")}</div>`;
}
