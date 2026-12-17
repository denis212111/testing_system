function createComponents(data) {
  const {
    page,
    request,
    session,
    initials,
    campus,
    test_timezone,
    url_for,
    formatDate,
  } = data;
  const escape = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  function campus_image() {
    let html = "";
    html += `
  <img class="campus-image" src="${escape(campus)}" width="1040" height="693" alt="">
`;
    return html;
  }
  function main_navigation(placement) {
    const teacher = session.role === "teacher";
    const admin = session.role === "admin";
    const links = [
      ...(admin
        ? [
            ["admin", "Организация"],
            ["people", "Пользователи"],
            ["structure", "Структура"],
            ["audit", "Журнал действий"],
          ]
        : [
            ...(teacher ? [["overview", "Обзор"]] : []),
            [
              teacher ? "teacher" : "student",
              "Мои тесты",
              [
                "student",
                "teacher",
                "edit",
                "start",
                "take",
                "result",
                "practice",
                "preview",
              ],
            ],
            ...(teacher
              ? [
                  ["groups", "Группы"],
                  ["calendar", "Календарь"],
                  ["bank", "Банк вопросов"],
                  ["reports", "Ведомости", ["reports", "results"]],
                  ["analytics", "Аналитика"],
                  ["archive", "Архив"],
                ]
              : [
                  ["favorites", "Избранное"],
                  ["calendar", "Календарь"],
                  ["join", "Мои группы"],
                ]),
          ]),
      ["account", "Личный кабинет", ["account", "profile"]],
      ["settings", "Настройки"],
    ];
    return `<nav class="${escape(placement)}" aria-label="Основное меню">${links
      .map(
        ([route, label, pages = [route]]) =>
          `<a class="account-link" href="${escape(url_for(route))}" ${pages.includes(page) ? 'aria-current="page"' : ""}>${icon(route)}${label}</a>`,
      )
      .join("")}</nav>`;
  }
  function local_date(date) {
    let html = "";
    html += escape(formatDate(date));
    return html;
  }
  function avatar(profile, display_name) {
    let html = "";
    if (profile && profile.has_avatar) {
      html += `
    <img class="profile-avatar" src="${escape(url_for("account_avatar"))}" alt="Фото профиля" width="82" height="82">`;
    } else {
      html += `
    <span class="profile-avatar" aria-hidden="true">${escape(initials.toUpperCase())}</span>`;
    }
    return html;
  }
  function meter(value, maximum, label, progress_id = null) {
    let html = "";
    html += `
  <div class="meter" data-level="${escape(maximum ? value / maximum : 0)}">
    <progress`;
    if (progress_id) {
      html += ` id="${escape(progress_id)}"`;
    }
    html += ` value="${escape(value)}" max="${escape(maximum || 1)}" aria-label="${escape(label)}"></progress>
    <span class="meter-fill" aria-hidden="true"></span>
  </div>
`;
    return html;
  }
  function question_fields(question = null) {
    let html = "";
    html += `
  <label>Вопрос <input name="prompt" maxlength="400" value="${escape(question ? question.prompt : "")}" required></label>`;
    for (const i of [0, 1, 2]) {
      html += `
    <label>Вариант ${escape(i + 1)}
      <input name="option" maxlength="160" value="${escape(question ? question.options[i].label : "")}" required>
    </label>`;
    }
    html += `
  <label>Правильный вариант
    <select name="correct">`;
    for (const i of [0, 1, 2]) {
      html += `
        <option value="${escape(i)}" `;
      if (question && question.options[i].correct) {
        html += `selected`;
      }
      html += `>${escape(i + 1)}</option>`;
    }
    html += `
    </select>
  </label>
`;
    return html;
  }
  function topic_filter(topics, selected_topic) {
    return `<div class="card catalog-tools" id="catalog-tools">
    <div class="catalog-controls">
      <label class="search-wrap"><span class="visually-hidden">Поиск по названию</span>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <input id="catalog-search" type="search" placeholder="Поиск по названию или теме"></label>
      <select aria-label="Сортировка" id="catalog-sort">
        <option value="recent">Сначала новые</option><option value="old">Сначала старые</option>
        <option value="name">По названию</option><option value="due">Ближайший срок</option>
      </select>
    </div>
    ${
      topics.length
        ? `<nav class="topic-links" aria-label="Темы">
      ${["", ...topics].map((topic) => `<a data-topic="${escape(topic)}" href="${escape(url_for(request.endpoint, { topic }))}" ${topic === selected_topic ? 'aria-current="true"' : ""}>${escape(topic || "Все темы")}</a>`).join("")}
    </nav>`
        : ""
    }
    </div>
    <div class="card" id="no-matches" role="status" hidden>Ничего не найдено. <button type="button" class="secondary" id="reset-search">Сбросить фильтры</button></div>`;
  }
  function student_tests(items, heading, section_id) {
    let html = "";
    if (items.length) {
      html += `
    <section class="workspace-section" aria-labelledby="${escape(section_id)}">
      <div class="section-bar">
        <h2 id="${escape(section_id)}">${escape(heading)}</h2>
        <span class="section-count" aria-label="Количество тестов">${escape(items.length)}</span>
      </div>
      <div class="test-list">`;
      for (const test of items) {
        html += `
          <article class="card test-card" data-test="${test.id}">
          ${!test.archived && test.assigned ? `<button type="button" class="star" data-favorite="${test.id}" aria-pressed="${test.favorite}" aria-label="Избранное · ${escape(test.title)}" title="${test.favorite ? "Убрать из избранного" : "В избранное"}">${test.favorite ? "★" : "☆"}</button>` : ""}
            <div class="test-card-copy">`;
        if (test.topic) {
          html += `<span class="pill topic-label">${escape(test.topic)}</span>`;
        }
        html += `
              <h3>${escape(test.title)}</h3>`;
        {
          html += `
                <ul class="test-meta"><li>Вопросов: ${test.question_count} · Попытки: ${test.used}/${test.max_attempts}</li>`;
          if (test.group_name) {
            html += `<li>Группа ${escape(test.group_name)}</li>`;
          }
          if (test.due_at) {
            html += `<li>До <time datetime="${escape(test.due_at)}">${local_date(test.due_at)}</time> (${escape(test_timezone.key)})</li>`;
          }
          if (test.duration_minutes) {
            html += `<li>${escape(test.duration_minutes)} мин на прохождение</li>`;
          }
          html += `
                </ul>`;
        }
        if (test.attempt_id) {
          html += `
                <p class="test-result">${escape(test.score)} из ${escape(test.total)} правильных ответов · Оценка ${grade(test)}</p>`;
        }
        html += `
            </div>`;
        if (test.attempt_id || test.started || test.canStart) {
          html += `
              <div class="test-card-action">`;
          if (test.attempt_id) {
            html += `
                  <a class="button secondary" href="${escape(url_for("result", { attempt_id: test.attempt_id }))}">Посмотреть результат</a>
                  ${test.canStart ? `<a class="button" href="${escape(url_for("take_test", { test_id: test.id }))}">Пройти ещё раз</a>` : ""}`;
          } else if (test.started) {
            html += `
                  <a class="button" href="${escape(url_for("take_test", { test_id: test.id }))}">Продолжить тест</a>`;
          } else {
            html += `
                  <a class="button secondary" href="${escape(url_for("take_test", { test_id: test.id }))}">Начать тест</a>`;
          }
          html += `
              </div>`;
        }
        html += `
          </article>`;
      }
      html += `
      </div>
    </section>`;
    }
    return html;
  }

  return {
    escape,
    campus_image,
    main_navigation,
    local_date,
    avatar,
    meter,
    question_fields,
    topic_filter,
    student_tests,
  };
}
