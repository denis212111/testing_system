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

  return { escape, campus_image, main_navigation, local_date, avatar, meter, question_fields, topic_filter, student_tests };
}
