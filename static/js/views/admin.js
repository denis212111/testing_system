const actionLabels = {
  login: "Вход",
  extend: "Продление срока",
  assess: "Проверка ответа",
  media: "Иллюстрация к заданию",
  register: "Регистрация",
  enroll: "Создан аккаунт",
  access: "Права доступа",
  faculty: "Добавлен факультет",
  program: "Добавлена специальность",
  organization: "Оформление организации",
  create: "Создана группа",
  members: "Состав группы",
  rotate: "Новый код группы",
  join: "Вступление в группу",
  new: "Создан тест",
  rename: "Название",
  topic: "Тема",
  folder: "Папка",
  publish: "Публикация",
  settings: "Параметры",
  import: "Импорт",
  add: "Добавление вопроса",
  edit: "Правка вопроса",
  delete: "Удаление вопроса",
  from_bank: "Из банка",
  copy: "Копирование",
  version: "Восстановление версии",
  archive: "Архивация",
  restore: "Возврат из архива",
  delete_bank: "Удаление из банка",
  save_bank: "В банк",
  favorite: "Избранное",
  feedback: "Комментарий",
  account_profile: "Изменён профиль",
  change_password: "Изменён пароль",
  recovery_code: "Выпуск резервного кода",
  start: "Начало теста",
  submit: "Сдача теста",
};
function renderAdmin({ page }, { escape }) {
  const { members, events, faculties, programs, stats } = db.admin;
  const roles = {
    student: "Студент",
    teacher: "Преподаватель",
    admin: "Администратор",
  };
  const form = (action, body, button = "Сохранить") =>
    `<form class="fields" method="post" data-command="${action}">${body}<button>${button}</button></form>`;
  const nameInput =
    '<label>Название<input name="name" required maxlength="100"></label>';
  const list = (rows) =>
    rows
      .map(
        (e) =>
          entry(
            e.username,
            actionLabels[e.action] || e.action,
            e.target || "",
          ) +
          "<small>" +
          formatDate(e.created_at) +
          "</small>",
      )
      .join("") || emptyPanel("Здесь появится история действий.");
  if (page === "audit") return panel("Последние 200 действий", list(events));
  if (page === "structure") {
    const add = faculties.length
      ? form(
          "program",
          `<label>Факультет<select name="faculty_id">${faculties.map((f) => `<option value="${f.id}">${escape(f.name)}</option>`).join("")}</select></label>` +
            nameInput,
          "Добавить специальность",
        )
      : "Сначала добавьте факультет.";
    return (
      `<div class="insight-grid">${panel("Новый факультет", form("faculty", nameInput, "Добавить факультет"))}${panel("Новая специальность", add)}</div>` +
      faculties
        .map((f) =>
          panel(
            escape(f.name),
            programs
              .filter((p) => p.faculty_id === f.id)
              .map((p) =>
                entry(
                  p.name,
                  "",
                  "Участников · " +
                    members.filter((u) => u.program_id === p.id).length,
                ),
              )
              .join("") || "Пока без специальностей",
          ),
        )
        .join("")
    );
  }
  if (page === "people") {
    const fields = (
      u,
    ) => `<label>Роль<select name="role">${["student", "teacher"].map((r) => `<option value="${r}" ${u.role === r ? "selected" : ""}>${roles[r]}</option>`).join("")}</select></label>
    <label>Специальность<select name="program_id"><option value="">Не выбрана</option>${programs.map((p) => `<option value="${p.id}" ${u.program_id === p.id ? "selected" : ""}>${escape(find(faculties, p.faculty_id).name)} · ${escape(p.name)}</option>`).join("")}</select></label>`;
    return panel(
      "Пользователи",
      `<details><summary>＋ Создать аккаунт</summary>${form(
        "enroll",
        `<label>Логин<input name="name" maxlength="80" autocomplete="off" required></label>
    <label>Начальный пароль<input type="password" name="password" minlength="8" maxlength="128" required autocomplete="new-password"></label>` +
          fields({}),
        "Создать",
      )}</details>
    <input id="member-filter" type="search" placeholder="Поиск по имени или логину" aria-label="Поиск пользователей">
    ${members
      .map(
        (
          u,
        ) => `<details id="member-${u.id}" class="member-edit"><summary>${escape(u.username)} ${escape(u.full_name)} · ${roles[u.role]} ${u.disabled ? " · Доступ закрыт" : ""}</summary>
    ${u.role === "admin" ? "Управление администратором доступно только на сервере." : form("access", `<input type="hidden" name="member_id" value="${u.id}">${fields(u)}<label class="inline-field"><input type="checkbox" name="disabled" ${u.disabled ? "checked" : ""}>Закрыть доступ</label><small>Сохранение завершит активные сеансы пользователя. Смена роли доступна до появления учебных данных.</small>`)}</details>`,
      )
      .join("")}`,
    );
  }
  return (
    kpis([
      [
        "Студенты",
        members.filter((u) => u.role === "student").length,
        "Все аккаунты",
        "groups",
      ],
      [
        "Преподаватели",
        members.filter((u) => u.role === "teacher").length,
        stats.groups + " групп",
        "account",
      ],
      ["Опубликовано", stats.tests, "Без архива", "teacher"],
      [
        "Средний результат",
        stats.average ? stats.average + "%" : "—",
        "Попыток · " + stats.attempts,
        "analytics",
      ],
    ]) +
    `<div class="insight-grid">${panel(
      "Настройки организации",
      form(
        "organization",
        `<label>Название<input name="name" value="${escape(db.organization.name)}" required maxlength="100"></label>
  <label>Логотип<input type="file" name="file" accept="image/png,image/webp,image/jpeg"><small>JPG, PNG или WebP до 2 МБ</small></label>
  ${db.organization.logo ? '<label class="inline-field"><input type="checkbox" name="remove"> Удалить логотип</label>' : ""}`,
      ),
    )}
  ${panel("Последние действия", list(events.slice(0, 4)), '<a href="?page=audit">Весь журнал</a>')}</div>`
  );
}
function versionPanel(test, escape) {
  const rows = db.versions;
  const folders = [...new Set(db.tests.map((t) => t.folder).filter(Boolean))];
  return `<section class="card">
  <details id="move-test" ${location.hash === "#move-test" ? "open" : ""}><summary>${icon("folder")} ${escape(test.folder || "Без папки")} · Переместить</summary>
  <form method="post" class="fields" data-command="folder">
  <input type="hidden" name="test_id" value="${test.id}">
  <label>Папка<input list="folders" maxlength="80" name="folder" value="${escape(test.folder)}" placeholder="Математика / 1 семестр"></label>
  <datalist id="folders">${folders.map((f) => `<option value="${escape(f)}"></option>`).join("")}</datalist>
  <small>Введите название или выберите существующую папку. Очистите поле, чтобы убрать тест из папки.</small><button>Сохранить</button></form></details>
  <details id="versions" ${params.has("version") || location.hash === "#versions" ? "open" : ""}><summary>История версий · ${rows.length}</summary>
  <p>Состояние до каждого сохранения. Восстановление создаёт отдельный черновик. Прошедший срок сбрасывается.</p>
  ${
    rows
      .map((v) => {
        const d = v.detail;
        return (
          entry(
            v.title,
            "До изменения · " +
              actionLabels[v.action] +
              " · Вопросов: " +
              v.count,
            formatDate(v.created_at),
            url_for("edit_test", { test_id: test.id, version: v.id }) +
              "#versions",
          ) +
          (d
            ? `<div class="notice"><b>${escape(d.title)}</b><p>${escape(d.topic || "Без темы")} · ${escape(d.folder || "Без папки")} · ${escape(
                db.groups
                  .filter((g) => (d.groups || [d.group_id]).includes(+g.id))
                  .map((g) => g.name)
                  .join(", ") || "Все студенты",
              )} · Попыток: ${d.max_attempts} · ${d.duration_minutes ? d.duration_minutes + " мин" : "Без таймера"} · ${d.due_at ? formatDate(d.due_at) : "Без срока"} · ${d.shuffle ? "Случайный порядок" : "По порядку"}</p>
    ${d.questions.map((q) => `<p>${escape(q.prompt)}<br>${escape(storedSolution(q))}</p>`).join("")}
    <form method="post" data-command="version"><input type="hidden" name="test_id" value="${test.id}"><input type="hidden" name="version_id" value="${v.id}"><button>Восстановить в черновик</button></form></div>`
            : "")
        );
      })
      .join("") || emptyPanel("Версии появятся после сохранения изменений.")
  }</details></section>`;
}
