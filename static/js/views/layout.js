function renderWorkspace(context) {
  const display_name = context.profile.full_name || context.session.username;
  const weeks = [0, 7, 14, 21].map((i) =>
    context.activity_days.slice(i, i + 7),
  );
  const data = { ...context, display_name, weeks };
  const ui = createComponents(data);
  const { page, title, session, profile, group_filter, url_for } = data;
  const { escape, main_navigation, avatar } = ui;
  let html = "";
  html += `
<div class="workspace-layout">
  <aside class="workspace-sidebar">
    ${main_navigation("workspace-nav")}
  </aside>
<main class="${escape(page == "profile" ? "profile-page" : "")}">`;
  if (["edit", "start", "take", "result"].includes(page)) {
    html += `
    <a class="back" href="${escape(url_for(session.role))}">← К списку тестов</a>`;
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
    html += escape(
      session.role == "teacher" ? "Преподаватель" : "Администратор",
    );
    if (profile && profile.institution) {
      html += ` · `;
      html += escape(profile.institution);
    }
    html += `</p>
      </div>
      <a class="button secondary profile-edit" href="${escape(url_for("account_profile"))}">Редактировать профиль</a>
    </section>`;
  } else if (
    !["overview", "student", "teacher", "edit", "result", "archive"].includes(
      page,
    )
  ) {
    html += `
    <h1>${escape(title)}</h1>`;
  }

  switch (page) {
    case "admin":
    case "audit":
    case "people":
    case "structure":
      html += renderAdmin(data, ui);
      break;
    case "analytics":
    case "overview":
      html += teacherOverview(data, ui);
      break;
    case "account":
    case "profile":
      html += renderAccount(data, ui);
      break;
    case "archive":
    case "teacher":
    case "groups":
      html += renderTeacher(data, ui);
      break;
    case "edit":
      html += renderEditor(data, ui);
      break;
    case "favorites":
    case "student":
    case "start":
    case "take":
    case "result":
      html += renderStudent(data, ui);
      break;
    case "reports":
    case "results":
      html += renderReports(data, ui);
      break;
    default:
      html += renderTools(data, ui);
  }
  html += `
</main></div>`;
  return html;
}
