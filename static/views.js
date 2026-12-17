function renderWorkspace({
  page,
  title,
  request,
  session,
  profile,
  profile_fields,
  initials,
  campus,
  test_timezone,
  groups,
  assigned,
  students,
  sections,
  topics,
  selected_topic,
  group_filter,
  tests,
  test,
  questions,
  available,
  completed_count,
  remaining_ms,
  selections,
  attempt,
  review,
  accuracy,
  stats,
  attempts,
  question_stats,
  summary,
  activity,
  activity_days,
  activity_today,
}) {
  const display_name = profile.full_name || session.username;
  const weeks = [0, 7, 14, 21].map((i) => activity_days.slice(i, i + 7));
  const escape = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  let html = "";
  function campus_image() {
    let html = "";
    html += `
  <img class="campus-image" src="${escape(campus)}" width="1040" height="693" alt="">
`;
    return html;
  }
  function main_navigation(placement) {
    let html = "";
    html += `
  <nav class="${escape(placement)}" aria-label="Основное меню">
    <a class="account-link" href="${escape(url_for("index"))}"`;
    if (
      ["student", "teacher", "edit", "start", "take", "result"].includes(page)
    ) {
      html += ` aria-current="${escape(["student", "teacher"].includes(page) ? "page" : "true")}"`;
    }
    html += `>Мои тесты</a>`;
    if (session.role == "teacher") {
      html += `
      <a class="account-link" href="${escape(url_for("groups"))}"`;
      if (page == "groups") {
        html += ` aria-current="page"`;
      }
      html += `>Группы</a>
      <a class="account-link" href="${escape(url_for("reports"))}"`;
      if (["reports", "results"].includes(page)) {
        html += ` aria-current="${escape(page == "reports" ? "page" : "true")}"`;
      }
      html += `>Ведомости</a>`;
    }
    html += `
    <a class="account-link" href="${escape(url_for("account"))}">Личный кабинет</a>
  </nav>
`;
    return html;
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
    let html = "";
    if (topics.length) {
      html += `
    <nav id="topic-sidebar" class="topic-sidebar card" aria-labelledby="topics-heading">
      <h2 id="topics-heading">Темы</h2>
      <div class="topic-links">
        <a href="${escape(url_for(request.endpoint))}"`;
      if (!selected_topic) {
        html += ` aria-current="true"`;
      }
      html += `>Все темы</a>`;
      for (const topic of topics) {
        html += `
          <a href="${escape(url_for(request.endpoint, { topic: topic }))}"`;
        if (topic == selected_topic) {
          html += ` aria-current="true"`;
        }
        html += `>${escape(topic)}</a>`;
      }
      html += `
      </div>
    </nav>
    <div id="topic-status" class="visually-hidden" role="status"></div>`;
    }
    return html;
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
          <article class="card test-card">
            <div class="test-card-copy">`;
        if (test.topic) {
          html += `<span class="pill topic-label">${escape(test.topic)}</span>`;
        }
        html += `
              <h3>${escape(test.title)}</h3>`;
        if (test.group_name || test.due_at || test.duration_minutes) {
          html += `
                <ul class="test-meta">`;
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
        if (test.attempt_id || !test.closed) {
          html += `
              <div class="test-card-action">`;
          if (test.attempt_id) {
            html += `
                  <a class="button secondary" href="${escape(url_for("result", { attempt_id: test.attempt_id }))}">Посмотреть результат</a>`;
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
  html += `
<div class="workspace-layout">
  <aside class="workspace-sidebar">
    ${main_navigation("workspace-nav")}
  </aside>
<main class="${escape(page == "profile" ? "profile-page" : "")}">`;
  if (["edit", "start", "take", "result"].includes(page)) {
    html += `
    <a class="back" href="${escape(url_for("index"))}">← К списку тестов</a>`;
  } else if (page == "results") {
    html += `
    <a class="back" href="${escape(url_for("reports", { group: group_filter || null }))}">← К ведомостям</a>`;
  } else if (page == "profile") {
    html += `
    <a class="back" href="${escape(url_for("account"))}">← В личный кабинет</a>`;
  }
  if (page == "account" && session.role == "student") {
    html += `
    <section class="card student-profile">
      ${avatar(profile, display_name)}
      <div class="student-profile-name">
        <h1>${escape(display_name)}</h1>
        <p>Студент`;
    if (profile && profile.institution) {
      html += ` · `;
      html += escape(profile.institution);
    }
    html += `</p>
      </div>
      <a class="button secondary profile-edit" href="${escape(url_for("account_profile"))}">Редактировать профиль</a>
    </section>`;
  } else if (page == "account") {
    html += `
    <section class="hero profile-hero">
      ${avatar(profile, display_name)}
      <div class="profile-heading">
        <h1>${escape(title)}</h1>
        <p class="profile-name">${escape(display_name)}</p>
        <p>`;
    html += escape(session.role == "teacher" ? "Преподаватель" : "Студент");
    if (profile && profile.institution) {
      html += ` · `;
      html += escape(profile.institution);
    }
    html += `</p>
      </div>
      <a class="button secondary profile-edit" href="${escape(url_for("account_profile"))}">Редактировать профиль</a>
    </section>`;
  } else if (!["student", "teacher", "edit", "result"].includes(page)) {
    html += `
    <h1>${escape(title)}</h1>`;
  }
  if (page == "profile") {
    html += `
    <form class="card fields profile-form" method="post" action="${escape(url_for("account_profile"))}" enctype="multipart/form-data">

      <h2>Личные данные</h2>
      <div class="profile-photo">
        ${avatar(profile, display_name)}
        <div class="fields profile-photo-fields">
          <label>Фото профиля
            <input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="avatar-hint">
            <small id="avatar-hint">JPG, PNG или WebP до 2 МБ. Фото хранится в профиле.</small>
          </label>`;
    if (profile && profile.has_avatar) {
      html += `
            <label class="inline-field"><input type="checkbox" name="remove_avatar" value="1"> Удалить текущее фото</label>`;
    }
    html += `
        </div>
      </div>
      <label>Имя и фамилия <input name="full_name" value="${escape(profile_fields.full_name)}" maxlength="100" autocomplete="name"></label>
      <label>Учебное заведение <input name="institution" value="${escape(profile_fields.institution)}" maxlength="120" autocomplete="organization"></label>
      <label>О себе <textarea name="about" rows="4" maxlength="500">${escape(profile_fields.about)}</textarea></label>
      <button>Сохранить профиль</button>
    </form>
    <section class="card profile-form profile-password" id="password" aria-labelledby="password-title">
      <h2 id="password-title">Смена пароля</h2>

      <form class="fields" method="post" action="${escape(url_for("change_password"))}">

        <label>Текущий пароль <input name="current_password" type="password" autocomplete="current-password" required></label>
        <label>Новый пароль <input name="new_password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
        <label>Повторите новый пароль <input name="confirm_password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
        <button>Изменить пароль</button>
      </form>
    </section>`;
  } else if (page == "account" && session.role == "student") {
    html += `
    <div class="student-account-grid">
      <section class="card activity-calendar" id="activity" aria-labelledby="activity-title">
        <div class="row activity-heading">
          <h2 id="activity-title">Учебная активность</h2>
          <span>${escape(activity_days[0][0].strftime("%d.%m"))}–${escape(activity_today.strftime("%d.%m"))}</span>
        </div>
        <table aria-labelledby="activity-title">
          <thead>
            <tr>`;
    for (const weekday of ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]) {
      html += `
                <th scope="col">${escape(weekday)}</th>`;
    }
    html += `
            </tr>
          </thead>
          <tbody>`;
    for (const week of weeks) {
      html += `
              <tr>`;
      for (const [date, count] of week) {
        html += `
                  <td>`;
        if (date <= activity_today) {
          html += `
                      <time datetime="${escape(date)}" class="activity-day`;
          if (count) {
            html += ` activity-day-complete`;
          }
          html += `"`;
          if (date == activity_today) {
            html += ` aria-current="date"`;
          }
          html += ` title="${escape(date.strftime("%d.%m.%Y"))} · Завершено тестов: ${escape(count)}">
                        <span aria-hidden="true">${escape(date.day)}</span>
                        <span class="visually-hidden">${escape(date.strftime("%d.%m.%Y"))} · Завершено тестов: ${escape(count)}</span>
                      </time>`;
        } else {
          html += `
                      <span class="activity-day activity-day-future" aria-hidden="true">${escape(date.day)}</span>`;
        }
        html += `
                  </td>`;
      }
      html += `
              </tr>`;
    }
    html += `
          </tbody>
        </table>
        <p class="activity-legend">Отмечены дни, в которые вы завершили тест.</p>
      </section>
      <div class="profile-aside">
        <section class="card profile-summary" aria-labelledby="summary-title">
          <h2 id="summary-title">Успеваемость</h2>
          <dl>`;
    for (const [label, value] of summary) {
      html += `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`;
    }
    html += `
          </dl>
        </section>`;
    if (profile && profile.about) {
      html += `
          <section class="card profile-about">
            <h2>О себе</h2>
            <p>${escape(profile.about)}</p>
          </section>`;
    }
    html += `
      </div>
      <section class="card profile-history" id="history" aria-labelledby="history-title">
        ${progressChart(activity, escape)}
        <div class="row">
          <h2 id="history-title">История тестов</h2>
          <a href="${escape(url_for("student"))}">К тестам</a>
        </div>`;
    for (const item of activity) {
      const rate = percent(item);
      html += `
          <article class="profile-attempt">
            <div class="row">
              <div>
                <h3>${escape(item.title)}</h3>
                <p><time datetime="${escape(item.submitted_at)}">${local_date(item.submitted_at)}</time> · ${escape(item.score)} из ${escape(item.total)} · Оценка ${grade(item)}</p>
              </div>
              <a class="button secondary" href="${escape(url_for("result", { attempt_id: item.id }))}" aria-label="Разбор — ${escape(item.title)}">Разбор</a>
            </div>
            <div class="profile-attempt-score">
              ${meter(rate, 100, "Результат: " + item.title)}
              <strong>${escape(rate.toLocaleString("ru"))}%</strong>
            </div>
          </article>`;
    }
    if (!activity.length) {
      html += `
          <p class="profile-history-empty">Здесь появятся результаты пройденных тестов.</p>`;
    }
    html += `
      </section>
    </div>`;
  } else if (page == "account") {
    html += `
    <section class="metrics" aria-label="Личная статистика">`;
    for (const [label, value] of summary) {
      html += `
        <article class="card metric"><h2>${escape(label)}</h2><strong>${escape(value)}</strong></article>`;
    }
    html += `
    </section>
    <section class="account-tests">
      <h2 class="section-title">Мои тесты</h2>`;
    for (const item of activity) {
      html += `
        <article class="card row">
          <div>
            <h3>${escape(item.title)}</h3>
            <p>${escape(item.published ? "Попыток: " + item.attempt_count : "Черновик")}</p>
          </div>`;
      if (item.published) {
        html += `
            <a class="button secondary" href="${escape(url_for("results", { test_id: item.id }))}">Ведомость</a>`;
      } else {
        html += `
            <a class="button secondary" href="${escape(url_for("edit_test", { test_id: item.id }))}">Редактировать</a>`;
      }
      html += `
        </article>`;
    }
    if (!activity.length) {
      html += `<p class="card">Вы ещё не создали тесты.</p>`;
    }
    html += `
      <a class="button" href="${escape(url_for("teacher"))}">Управление тестами</a>
    </section>`;
  } else if (page == "teacher") {
    html += `
    <div class="workspace-heading">
      <h1>${escape(title)}</h1>
      <a class="button" href="#new-test">Создать тест</a>
    </div>
    ${topic_filter(topics, selected_topic)}
    <section id="test-results" aria-label="Список тестов" data-count="${escape(tests.length)}">`;
    for (const [published, heading, section_id] of sections) {
      const items = tests.filter((t) => t.published === published);
      html += `
        <section class="card test-table`;
      if (published) {
        html += ` published-tests`;
      }
      html += `" aria-labelledby="${escape(section_id)}">
          <div class="test-table-heading">
            <h2 id="${escape(section_id)}">${escape(heading)}</h2>
            <span class="section-count">${escape(items.length)}</span>
          </div>`;
      if (items.length) {
        html += `
            <table aria-labelledby="${escape(section_id)}">
              <thead>
                <tr><th scope="col">Название</th><th scope="col">Действия</th></tr>
              </thead>
              <tbody>`;
        for (const test of items) {
          html += `
                  <tr>
                    <th scope="row">`;
          if (published) {
            html += `
                        <a class="registry-title" href="${escape(url_for("edit_test", { test_id: test.id }))}">${escape(test.title)}</a>`;
          } else {
            html += `
                        ${escape(test.title)}`;
          }
          if (test.topic) {
            html += `<small class="test-table-topic">${escape(test.topic)}</small>`;
          }
          html += `
                    </th>
                    <td>`;
          if (published) {
            html += `
                        <a class="button secondary" href="${escape(url_for("results", { test_id: test.id }))}">Ведомость</a>`;
          } else {
            html += `
                        <a class="button secondary" href="${escape(url_for("edit_test", { test_id: test.id }))}">Редактировать</a>`;
          }
          html += `
                    </td>
                  </tr>`;
        }
        html += `
              </tbody>
            </table>`;
      } else {
        html += `
            <p class="test-table-empty">${escape(published ? "В списке нет опубликованных тестов." : "В списке нет черновиков.")}</p>`;
      }
      html += `
        </section>`;
    }
    html += `
    </section>
    <form id="new-test" class="card fields workspace-form" method="post">

      <h2>Новый тест</h2>
      <label>Название <input name="title" maxlength="120" required></label>
      <label>Тема <input name="topic" maxlength="60" placeholder="Например, Программирование"></label>
      <button>Создать черновик</button>
    </form>`;
  } else if (page == "groups") {
    html += `
    <form class="card fields" method="post">

      <label>Название группы <input name="name" maxlength="80" placeholder="Например, ИС-405" required></label>
      <button name="action" value="create">Создать группу</button>
    </form>`;
    for (const group of groups) {
      html += `
      <article class="card">
        <div class="row"><h2>${escape(group.name)}</h2><span class="pill">Студентов: ${escape(group.members.length)}</span></div>`;
      if (students.length) {
        html += `
          <details>
            <summary>Изменить состав</summary>
            <form class="fields" method="post">
              <input type="hidden" name="group_id" value="${escape(group.id)}">
              <fieldset class="member-list">
                <legend>Студенты</legend>`;
        for (const student of students) {
          html += `
                  <label><input type="checkbox" name="student_id" value="${escape(student.id)}"`;
          if (group.members.includes(student.id)) {
            html += ` checked`;
          }
          html += `> ${escape(student.username)}</label>`;
        }
        html += `
              </fieldset>
              <button name="action" value="members">Сохранить состав</button>
            </form>
          </details>`;
      } else {
        html += `<p>В системе пока нет аккаунтов студентов.</p>`;
      }
      html += `
      </article>`;
    }
  } else if (page == "edit") {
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
    } else {
      html += `
          <a class="button" href="#new-question">Добавить вопрос</a>`;
    }
    html += `
      </div>
    </div>
    <form class="card topic-edit" method="post">

      <label for="test-topic">Тема</label>
      <input id="test-topic" name="topic" maxlength="60" value="${escape(test.topic || "")}" placeholder="Без темы">
      <button class="secondary" name="action" value="topic">Сохранить тему</button>
    </form>`;
    if (test.published) {
      html += `
      <div class="card test-info">
        <div><strong>Доступ</strong><p>`;
      for (const group of assigned) {
        html += escape(group.name);
      }
      if (!assigned.length) {
        html += `Все студенты`;
      }
      html += `</p></div>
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
        <div class="settings-grid">
          <label>Кому доступен тест
            <select name="group_id">
              <option value="">Всем студентам</option>`;
      for (const group of groups) {
        html += `
                <option value="${escape(group.id)}"`;
        if (group.id == test.group_id) {
          html += ` selected`;
        }
        html += `>${escape(group.name)}</option>`;
      }
      html += `
            </select>
          </label>
          <label>Лимит, минуты
            <input name="duration_minutes" type="number" min="1" max="180" placeholder="Без ограничения" value="${escape(test.duration_minutes || "")}">
          </label>
          <label>Сдать до (${escape(test_timezone.key)})
            <input name="due_at" type="datetime-local" value="${escape(test.due_at ? new Date(Date.parse(test.due_at) - new Date(test.due_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "")}">
          </label>
        </div>
        <button class="secondary" name="action" value="settings">Сохранить условия</button>
      </form>
      </details>`;
    }
    html += `
    <div class="section-bar">
      <h2>Вопросы</h2>
      <span class="section-count" aria-label="Количество вопросов">${escape(questions.length)}</span>
    </div>`;
    for (const [index, question] of questions.entries()) {
      html += `
      <article class="card editor-question">
        <h3>${escape(index + 1)}. ${escape(question.prompt)}</h3>
        <ul class="editor-options">`;
      for (const option of question.options) {
        html += `
            <li class="${escape(option.correct ? "is-correct" : "")}">
              <span>${escape(option.label)}</span>`;
        if (option.correct) {
          html += `<span class="pill success">Правильный ответ</span>`;
        }
        html += `
            </li>`;
      }
      html += `
        </ul>`;
      if (!test.published) {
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
    if (!test.published) {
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
            <p>После публикации тест станет доступен студентам, а вопросы будут зафиксированы.</p>
          </div>
          <button name="action" value="publish">Опубликовать тест</button>
        </form>`;
      }
    }
  } else if (page == "student") {
    html += `
    <section class="campus-banner" aria-labelledby="student-tests-title">
      <div class="campus-banner-copy">
        <h1 id="student-tests-title">${escape(title)}</h1>
        <dl class="campus-counts">
          <div><dt>Открыто</dt><dd>${escape(available)}</dd></div>
          <div><dt>Пройдено</dt><dd>${escape(completed_count)}</dd></div>
        </dl>`;
    if (completed_count) {
      html += `
          <a class="campus-results-link" href="${escape(url_for("account"))}">Моя успеваемость <span aria-hidden="true">→</span></a>`;
    }
    html += `
      </div>
      ${campus_image()}
    </section>
    ${topic_filter(topics, selected_topic)}
    <div id="test-results" data-count="${escape(tests.length)}">`;
    if (tests.length) {
      const pending = tests.filter((t) => !t.attempt_id);
      const open_tests = pending.filter((t) => !t.closed);
      html += `
        ${student_tests(
          open_tests.filter((t) => t.started),
          "В процессе",
          "in-progress",
        )}
        ${student_tests(
          open_tests.filter((t) => !t.started),
          "Доступные",
          "available",
        )}
        ${student_tests(
          tests.filter((t) => t.attempt_id),
          "Пройденные",
          "completed",
        )}
        ${student_tests(
          pending.filter((t) => t.closed),
          "Срок прошёл",
          "closed",
        )}`;
    } else {
      html += `
        <div class="card empty-state">
          <h2>Заданий пока нет</h2>
          <p>Опубликованные для вас тесты появятся здесь.</p>
        </div>`;
    }
    html += `
    </div>`;
  } else if (page == "start") {
    html += `
    <form class="card fields test-rules" method="post">
      <h2>Правила прохождения</h2>
      <dl class="test-facts">
        <div><dt>Вопросов</dt><dd>${test.question_count}</dd></div>
        <div><dt>Время</dt><dd>${test.duration_minutes ? test.duration_minutes + " мин" : "Без лимита"}</dd></div>
        <div><dt>Срок сдачи</dt><dd>${test.due_at ? local_date(test.due_at) + " (" + escape(test_timezone.key) + ")" : "Без срока"}</dd></div>
      </dl>
      <ol>
        <li>У вас одна попытка. Она начнётся после нажатия «Начать прохождение».</li>
        <li>Выберите один вариант и нажмите «Ответить». До нажатия можно изменить выбор.</li>
        <li>Подтверждённые ответы сохраняются. Вернуться к предыдущему вопросу нельзя.</li>
        ${test.duration_minutes || test.due_at ? `<li>${test.duration_minutes ? "Отсчёт начнётся вместе с попыткой и продолжится, даже если закрыть страницу. " : ""}${test.due_at && test.duration_minutes ? "Если срок сдачи наступит раньше, тест закончится в этот момент. " : ""}Когда время истечёт, зачтутся только подтверждённые ответы.</li>` : ""}
        <li>За верный ответ начисляется 1 балл, за ошибку или пропуск — 0. После последнего ответа вы увидите оценку и разбор.</li>
      </ol>
      <p>${gradeScale}</p>
      <button name="action" value="start">Начать прохождение</button>
    </form>`;
  } else if (page == "take") {
    const [question] = questions;
    const count = Object.keys(selections).length;
    const total = test.question_count;
    html += `<form id="test-form" method="post">
      <section class="card test-progress" aria-label="Ход тестирования">
        <div class="row"><strong>${question ? "Вопрос " + (count + 1) + " из " + total : "Все ответы сохранены"}</strong>
        ${remaining_ms != null ? '<span class="pill timer">Осталось <output id="test-timer"></output></span>' : ""}</div>
        ${meter(count, total, "Подтверждено ответов", "answer-progress")}
      </section>`;
    if (question) {
      html += `<fieldset class="card"><legend>${escape(question.prompt)}</legend>`;
      for (const option of question.options)
        html += `<label class="choice"><input required type="radio" name="option_id" value="${escape(option.id)}"> ${escape(option.label)}</label>`;
      html += "</fieldset>";
    }
    html += `<div class="row"><button ${question ? "disabled" : ""}>${question ? "Ответить" : "Показать результат"}</button>
    <span>${question && count + 1 === total ? "Последний ответ завершит тест" : ""}</span></div>
    <p id="save-status" role="status"></p></form>`;
  } else if (page == "result") {
    html += `
    <section class="result-record" aria-labelledby="result-title">
      <div class="result-record-copy">
        <p class="result-record-label">Результат теста</p>
        <h1 id="result-title">${escape(title)}</h1>
        <p>${escape(attempt.score)} из ${escape(attempt.total)} правильных ответов</p>
        <p><strong>Оценка ${grade(attempt)}</strong> · ${gradeScale}</p>
        <p class="result-date"><time datetime="${escape(attempt.submitted_at)}">${local_date(attempt.submitted_at)}</time> · ${escape(test_timezone.key)}</p>
      </div>
      <div class="result-mark">
        <strong>${escape(accuracy.toLocaleString("ru"))}%</strong>
        <span>Точность</span>
      </div>
    </section>`;
    if (review.length) {
      html += `
      <h2 class="section-title">Разбор ответов</h2>`;
      for (const [index, answer] of review.entries()) {
        html += `
        <article class="card review result-review">`;
        if (answer.is_correct) {
          html += `
            <span class="pill success">Верно</span>`;
        } else if (answer.selected_label == null) {
          html += `
            <span class="pill">Пропущен</span>`;
        } else {
          html += `
            <span class="pill mistake">Ошибка</span>`;
        }
        html += `
          <h3>${escape(index + 1)}. ${escape(answer.prompt)}</h3>
          <p>Ваш ответ: ${escape(answer.selected_label || "нет ответа")}</p>`;
        if (!answer.is_correct) {
          html += `<p><strong>Правильный ответ:</strong> ${escape(answer.correct_label)}</p>`;
        }
        html += `
        </article>`;
      }
    }
  } else if (page == "reports") {
    html += `
    <form class="card reports-filter" method="get" action="${escape(url_for("reports"))}">
      <div>
        <label for="report-group">Учебная группа</label>
        <select id="report-group" name="group">
          <option value="">Все тесты</option>`;
    for (const group of groups) {
      html += `
            <option value="${escape(group.id)}"`;
      if (group_filter == group.id) {
        html += ` selected`;
      }
      html += `>${escape(group.name)}</option>`;
    }
    html += `
          <option value="ungrouped"`;
    if (group_filter == "ungrouped") {
      html += ` selected`;
    }
    html += `>Без группы</option>
        </select>
      </div>
      <button type="submit">Показать</button>
    </form>`;
    if (tests.length) {
      html += `
      <div class="card test-table reports-table">
        <table role="table" aria-label="Ведомости опубликованных тестов">
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">Тест</th>
              <th role="columnheader" scope="col">Завершили</th>
              <th role="columnheader" scope="col">Средний результат</th>
              <th role="columnheader" scope="col">Действия</th>
            </tr>
          </thead>
          <tbody role="rowgroup">`;
      for (const test of tests) {
        const result = stats[test.id];
        html += `
              <tr role="row">
                <th role="rowheader" scope="row">
                  ${escape(test.title)}
                  <small class="test-table-topic">`;
        html += escape(test.group_name || "Без группы");
        if (test.topic) {
          html += ` · `;
          html += escape(test.topic);
        }
        html += `</small>
                </th>
                <td role="cell">
                  <span class="report-mobile-label" aria-hidden="true">Завершили</span>
                  ${escape(result ? result.submitted : 0)}
                </td>
                <td role="cell">
                  <span class="report-mobile-label" aria-hidden="true">Средний результат</span>
                  ${escape(result ? result.average_result.toLocaleString("ru") + "%" : "—")}
                </td>
                <td role="cell">
                  <div class="reports-actions">
                    <a class="button secondary" href="${escape(url_for("results", { test_id: test.id, group: group_filter || null }))}" aria-label="Открыть ведомость — ${escape(test.title)}">Открыть</a>
                    <a class="button secondary" href="${escape(url_for("results", { test_id: test.id, format: "xlsx" }))}" aria-label="Скачать Excel — ${escape(test.title)}">Excel</a>
                  </div>
                </td>
              </tr>`;
      }
      html += `
          </tbody>
        </table>
      </div>`;
    } else {
      html += `
      <p class="card empty-state">${escape(group_filter ? "Нет опубликованных тестов по этому фильтру." : "Опубликованные тесты появятся здесь.")}</p>`;
    }
  } else if (page == "results") {
    html += `
    <div class="row results-header">
      <h2>Ведомость результатов</h2>
      <a class="button secondary" href="${escape(url_for("results", { test_id: test.id, format: "xlsx" }))}">Скачать Excel</a>
    </div>`;
    if (attempts.length) {
      html += `
      <div class="card table">
        <table>
          <thead><tr><th>Студент</th><th>Баллы</th><th>Результат</th><th>Оценка</th><th>Дата и время (${escape(test_timezone.key)})</th></tr></thead>
          <tbody>`;
      for (const attempt of attempts) {
        html += `
            <tr><td>${escape(attempt.username)}</td><td>${escape(attempt.score)} из ${escape(attempt.total)}</td><td>${escape(percent(attempt).toLocaleString("ru"))}%</td><td>${grade(attempt)}</td><td>${local_date(attempt.submitted_at)}</td></tr>`;
      }
      html += `</tbody>
        </table>
      </div>`;
    } else {
      html += `<p>Студенты ещё не прошли тест.</p>`;
    }
    if (attempts.length && question_stats.length) {
      html += `
      <h2 class="section-title">Статистика по вопросам</h2>
      <section class="card">`;
      for (const item of question_stats) {
        html += `
          <article class="question-stat">
            <div class="row"><h3>${escape(item.prompt)}</h3><span class="pill ${escape(item.wrong ? "mistake" : "success")}">Ошибки: ${escape(item.wrong)}</span></div>
            ${meter(item.correct, item.recorded, "Верные ответы: " + item.prompt)}
            <p>Верно: ${escape(item.correct)} из ${escape(item.recorded)} · Пропуски: ${escape(item.skipped)}</p>
          </article>`;
      }
      if (!question_stats.length) {
        html += `<p>Для этих попыток подробные ответы отсутствуют.</p>`;
      }
      html += `
      </section>`;
    }
  }
  html += `
</main></div>`;
  return html;
}
