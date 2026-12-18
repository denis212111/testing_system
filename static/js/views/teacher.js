function renderTeacher(data, ui) {
  const {
    page,
    title,
    groups,
    students,
    sections,
    topics,
    selected_topic,
    tests,
    url_for,
  } = data;
  const { escape, topic_filter } = ui;
  let html = "";
  if (["teacher", "archive"].includes(page)) {
    html += `
    <div class="workspace-heading">
      <h1>${escape(title)}</h1>
      ${page === "teacher" ? '<a class="button" href="#new-test">Создать тест</a>' : ""}
    </div>
    ${topic_filter(topics, selected_topic)}
    <div class="folder-control"><label for="folder-filter">${icon("folder")} Папка</label>
    <select id="folder-filter"><option value="">Все папки</option><option value="-">Без папки</option>
    ${[...new Set(tests.map((t) => t.folder).filter(Boolean))]
      .sort()
      .map((f) => `<option value="+${escape(f)}">${escape(f)}</option>`)
      .join("")}</select></div>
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
                  <tr data-test="${test.id}">
                    <th scope="row">`;
          if (published) {
            html += `
                        <a class="registry-title" href="${escape(url_for("edit_test", { test_id: test.id }))}">${escape(test.title)}</a>`;
          } else {
            html += `
                        ${escape(test.title)}`;
          }
          if (test.folder)
            html += `<small class="test-table-topic">${icon("folder")} ${escape(test.folder)}</small>`;
          if (test.topic) {
            html += `<small class="test-table-topic">${escape(test.topic)}</small>`;
          }
          html += `
                      <small class="test-table-topic">${escape(test.group_name || "Все студенты")} · Вопросов: ${test.rules.sample || test.question_count}${test.rules.adaptive ? " · Адаптивный" : ""}${test.opens_at && Date.parse(test.opens_at) > Date.now() ? " · Откроется " + ui.local_date(test.opens_at) : ""}${test.due_at ? " · До " + ui.local_date(test.due_at) : ""}</small>
                    </th>
                    <td><div class="table-actions">`;
          if (published) {
            html += `
                        <a class="button secondary" href="${escape(url_for("results", { test_id: test.id }))}">Ведомость</a>`;
          } else {
            html += `
                        <a class="button secondary" href="${escape(url_for("edit_test", { test_id: test.id }))}">${test.archived ? "Открыть" : "Редактировать"}</a>`;
          }
          html += `
                    <details class="action-menu"><summary aria-label="Действия · ${escape(test.title)}">Ещё ▾</summary>
                    <div>
                      <a href="?page=edit_test&amp;test_id=${test.id}#versions">История версий</a>
                      <a href="?page=edit_test&amp;test_id=${test.id}#move-test">Переместить</a>
                      <button data-task="copy" data-id="${test.id}">Копировать</button>
                      <button data-task="${test.archived ? "restore" : "archive"}" data-id="${test.id}">${test.archived ? "Вернуть" : "В архив"}</button>
                    </div></details>
                    </div></td>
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
    </section>`;
    if (page === "teacher")
      html += `<form id="new-test" class="card fields workspace-form" method="post">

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
      <article id="group-${group.id}" class="card">
        <div class="row"><h2>${escape(group.name)}</h2><span class="pill">Студентов: ${escape(group.members.length)}</span></div>
        <div class="invite actions"><span>Код приглашения</span><strong>${escape(group.invite_code)}</strong>
        <button type="button" class="secondary" data-clipboard="${escape(group.invite_code)}">Скопировать</button>
        <button type="button" class="secondary" data-task="rotate" data-id="${group.id}">Сменить код</button></div>
        <details><summary>Показать QR-код</summary><img width="200" height="200" loading="lazy" src="/api/qr/${group.id}" alt="QR-код для вступления в группу"><p>Отсканируйте код. Если сканер показывает текст, вставьте его в разделе «Мои группы».</p></details>`;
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
  }
  return html;
}
