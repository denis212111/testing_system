function localInput(date) {
  return date
    ? new Date(Date.parse(date) - new Date(date).getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
}
function extensionPanel(data, escape) {
  const { test, students, assigned } = data;
  if (!test.published || !test.due_at || test.archived) return "";
  const eligible = students.filter(
    (s) => !assigned.length || assigned.some((g) => g.members.includes(s.id)),
  );
  return `<details class="card"><summary>Индивидуальные сроки</summary><p>Продление действует для новых попыток до открытия разбора. Таймер начатой попытки сохранится.</p>
  <form class="fields" data-command="extend">
    <input type="hidden" name="test_id" value="${test.id}">
    <label>Студент<select name="member_id" required>${eligible.map((s) => `<option value="${s.id}">${escape(s.full_name || s.username)}</option>`).join("")}</select></label>
    <label>Новый срок<input type="datetime-local" name="until_at" required></label>
    <button>Продлить срок</button>
  </form>${db.extensions.map((e) => `<p>${escape(find(students, e.student_id)?.username)} · до ${formatDate(e.until_at)}</p>`).join("")}</details>`;
}

function renderEditor(data, ui) {
  const { title, test_timezone, groups, assigned, test, questions, url_for } =
    data;
  const { escape, local_date, question_fields } = ui;
  const editable = !test.archived && !test.published;
  let html = "";
  html += `
    <div class="workspace-heading">
      <div>
        <span class="pill ${escape(test.published ? "success" : "")}">${escape(test.published ? "Опубликован" : "Черновик")}</span>
        <h1>${escape(title)}</h1>
      </div>
      <div class="actions">`;
  if (test.published) {
    html += `
          <a class="button" href="${escape(url_for("results", { test_id: test.id }))}">Открыть ведомость</a>`;
  } else if (editable) {
    html += `
          <a class="button" href="#new-question">Добавить вопрос</a>`;
  }
  html += `
      ${questions.length ? `<a class="button secondary" href="?page=preview&amp;test_id=${test.id}">Предпросмотр</a>` : ""}
      <button class="secondary" data-task="copy" data-id="${test.id}">Копировать</button>
      </div>
    </div>`;
  html += versionPanel(test, escape) + extensionPanel(data, escape);
  if (test.archived)
    html += `<div class="card row">Тест в архиве <button data-task="restore" data-id="${test.id}">Вернуть из архива</button></div>`;
  else
    html += `<form class="card topic-edit" method="post">

      <label for="test-topic">Тема</label>
      <input id="test-topic" name="topic" maxlength="60" value="${escape(test.topic || "")}" placeholder="Без темы">
      <button class="secondary" name="action" value="topic">Сохранить тему</button>
    </form>`;
  if (!editable) {
    html += `
      <div class="card"><b>${test.rules.adaptive ? "Адаптивный тест" : "Обычный тест"}</b> · Вопросов в варианте ${test.rules.sample || test.question_count} · ${scaleText(test)} ${test.opens_at ? " · Открытие " + local_date(test.opens_at) : ""}</div>
      <div class="card test-info">
        <div><strong>Доступ</strong><p>`;
    for (const group of assigned) {
      html += escape(group.name) + (group === assigned.at(-1) ? "" : ", ");
    }
    if (!assigned.length) {
      html += `Все студенты`;
    }
    html += `</p></div>
        <div><strong>Попытки</strong><p>${test.max_attempts} · ${test.rules.adaptive ? "Подбор по сложности" : test.shuffle || test.rules.sample ? "Случайный порядок" : "По порядку"}</p></div>
        <div><strong>Лимит</strong><p>${escape(test.duration_minutes ? test.duration_minutes + " мин" : "Без ограничения")}</p></div>
        <div><strong>Срок сдачи</strong><p>${escape(test.due_at ? local_date(test.due_at) : "Без срока")}</p></div>
      </div>`;
  } else {
    html += `
      <details class="card editor-settings">
      <summary>Название и условия прохождения</summary>
      <form class="card fields" method="post">

        <label>Название теста <input name="title" value="${escape(test.title)}" maxlength="120" required></label>
        <button class="secondary" name="action" value="rename">Сохранить название</button>
      </form>
      <form class="card fields" method="post">

        <h2>Условия прохождения</h2>
        <fieldset class="audience"><legend>Кому доступен тест</legend><p>Если ничего не выбрано, тест доступен всем студентам.</p>
          ${groups.map((g) => `<label class="inline-field"><input type="checkbox" name="group_ids" value="${g.id}" ${test.group_ids.includes(g.id) ? "checked" : ""}>${escape(g.name)}</label>`).join("")}</fieldset>
        <div class="settings-grid">
          <label>Открыть с (${escape(test_timezone.key)})<input type="datetime-local" name="opens_at" value="${localInput(test.opens_at)}"></label>
          <label>Вопросов в варианте<input name="sample" type="number" min="1" max="1000" placeholder="Все вопросы" value="${test.rules.sample || ""}"></label>

          <label>Количество попыток<input name="max_attempts" type="number" min="1" max="10" value="${test.max_attempts}" required></label>
          <label>Лимит, минуты
            <input name="duration_minutes" type="number" min="1" max="180" placeholder="Без ограничения" value="${escape(test.duration_minutes || "")}">
          </label>
          <label>Сдать до (${escape(test_timezone.key)})
            <input name="due_at" type="datetime-local" value="${escape(test.due_at ? new Date(Date.parse(test.due_at) - new Date(test.due_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "")}">
          </label>
        </div>
        <label class="inline-field"><input type="checkbox" name="shuffle" ${test.shuffle ? "checked" : ""}> Перемешивать вопросы для каждой попытки</label>
        <label class="inline-field"><input type="checkbox" name="adaptive" ${test.rules.adaptive ? "checked" : ""}> Адаптивный тест</label>
        <small>Начинаем со средней сложности. После верного ответа вопрос усложняется, после ошибки — упрощается. Нужны разные уровни и автоматическая проверка. Если задан размер варианта, сервер выбирает вопросы из всего теста.</small>
        <fieldset class="audience"><legend>Минимальный процент для оценки</legend>
        <div class="settings-grid">${test.scale.map((v, i) => `<label>«${i + 3}» от, %<input type="number" name="scale" min="1" max="100" required value="${v}"></label>`).join("")}</div></fieldset>
        <button class="secondary" name="action" value="settings">Сохранить условия</button>
      </form>
      </details>
      <div class="card">
        <div class="row"><h2>Добавить готовые вопросы</h2><a href="?page=bank&amp;test_id=${test.id}">Открыть банк вопросов →</a></div>
        <details><summary>Импорт из Excel</summary>
          <p>Первые пять столбцов — вопрос, три варианта ответа и номер верного варианта от 1 до 3. Оставьте заголовки в первой строке.</p>
          <button type="button" class="secondary" id="template-download">Скачать шаблон .xlsx</button>
          <form id="import-file" class="fields" method="post">
            <label>Файл .xlsx, до 2 МБ и 100 вопросов<input type="file" name="file" accept=".xlsx" required></label>
            <button>Загрузить вопросы</button>
          </form>
        </details>
      </div>`;
  }
  html += `
    <div class="section-bar">
      <h2>Вопросы</h2>
      <span class="section-count" aria-label="Количество вопросов">${escape(questions.length)}</span>
    </div>`;
  for (const [index, question] of questions.entries()) {
    html += `
      <article class="card editor-question">
        <small>${Grading.kinds[Grading.kind(question)]} · Баллы ${Grading.points(question)} · Сложность ${question.spec.difficulty || 2}/3 ${escape(question.spec.skill)}</small>
        <h3>${escape(index + 1)}. ${escape(question.prompt)}</h3>${attachments(question)}
        ${question.spec.explanation ? "<p>" + escape(question.spec.explanation) + "</p>" : ""}
        <ul class="editor-options">`;
    for (const [pos, option] of question.options.entries()) {
      html += `
            <li class="${escape(option.correct ? "is-correct" : "")}">
              <span>${question.spec.kind === "order" ? pos + 1 + ". " : ""}${escape(option.label)}${question.spec.pairs ? " → " + escape(question.spec.pairs[pos]) : ""}</span>`;
      if (option.correct) {
        html += `<span class="pill success">Правильный ответ</span>`;
      }
      html += `
            </li>`;
    }
    html += `
        </ul>
        <button type="button" class="secondary" data-task="save_bank" data-id="${question.id}">Сохранить в банк</button>`;
    if (editable) {
      html += `
          <details>
            <summary>Редактировать вопрос</summary>
            <form class="fields" method="post">
              <input type="hidden" name="question_id" value="${escape(question.id)}">
              ${question_fields(question)}
              <button name="action" value="edit">Сохранить вопрос</button>
            </form>
          </details>
          <form method="post">
            <input type="hidden" name="question_id" value="${escape(question.id)}">
            <button class="quiet-danger" name="action" value="delete">Удалить вопрос</button>
          </form>`;
    }
    html += `
      </article>`;
  }
  if (!questions.length) {
    html += `
      <p class="card empty-state">Добавьте первый вопрос, чтобы опубликовать тест.</p>`;
  }
  if (editable) {
    html += `
      <form id="new-question" class="card fields workspace-form" method="post">
        <h2>Новый вопрос</h2>${question_fields()}
        <button name="action" value="add">Добавить вопрос</button>
      </form>`;
    if (questions.length) {
      html += `
        <form class="card publish-panel" method="post">

          <div>
            <h2>Публикация</h2>
            <p>После публикации вопросы фиксируются. Доступ откроется ${test.opens_at ? local_date(test.opens_at) : "сразу"}.</p>
          </div>
          <button name="action" value="publish">Опубликовать тест</button>
        </form>`;
    }
  }
  return html;
}
