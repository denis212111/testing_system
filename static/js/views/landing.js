function demoView(role) {
  const teacher = role === "teacher";
  const values = teacher
    ? [60, 67, 63, 75, 71, 77, 80, 74, 85, 81, 91, 88]
    : [60, 80, 60, 80, 80, 100, 80, 100];
  const plot = linePlot(
    values.map((value, i) => ({
      value,
      day: i * 2 + 1 + ".04",
      label: i * 2 + 1 + " апреля · " + value + "%",
    })),
  );
  const entries = teacher
    ? [
        ["ИС-21", "24 студента", "92%"],
        ["ИС-22", "22 студента", "86%"],
        ["ИС-23", "26 студентов", "81%"],
      ]
    : [
        ["Базы данных", "Сдать сегодня", "16:00"],
        ["Алгоритмы", "Сдать завтра", "12:00"],
        ["Веб-дизайн", "Сдать в пятницу", "15:30"],
      ];
  return `<div class="demo-toolbar">
    ${page === "demo"
      ? '<a href="?page=index">← На главную</a>'
      : '<a href="?page=demo" aria-label="Развернуть демо кабинета">Демо кабинета ↗</a>'}
    <div class="segments" role="group" aria-label="Роль в демо">
      <button data-demo="teacher" aria-pressed="${teacher}">Преподаватель</button>
      <button data-demo="student" aria-pressed="${!teacher}">Студент</button>
    </div>
  </div>
  <div class="demo-canvas"><div class="demo-rail">${["overview", "teacher", "groups", "calendar", "analytics", "settings"].map(icon).join("")}</div>
  <div class="demo-content">
  ${kpis(
    teacher
      ? [
          ["Студенты", 72, "3 группы", "groups"],
          ["Тесты", 12, "Активны", "teacher"],
          ["Средний балл", "4,3", "За месяц", "analytics"],
        ]
      : [
          ["Пройдено", 8, "Из 11", "check"],
          ["К сдаче", 3, "На неделе", "teacher"],
          ["Средний балл", "4,1", "За месяц", "analytics"],
        ],
  )}
  ${panel("Успеваемость", plot, "<small>Апрель · %</small>")}
  ${panel(teacher ? "Учебные группы" : "Ближайшие сроки", entries.map((args) => entry(...args)).join(""))}</div></div>`;
}
function landing() {
  document.body.className = "landing";
  document.querySelector(".brand").insertAdjacentHTML(
    "afterend",
    '<a class="header-login" href="?page=login">Войти</a>',
  );
  document.querySelector(".auth-layout").outerHTML = `<main class="public-main">
  <section class="intro">
    <div class="intro-copy">
    <span class="eyebrow"><i></i> Платформа для учебных групп</span>
    <h1>Проверяйте знания.<br><em>Следите за <br>прогрессом.</em></h1>
    <p>Назначайте тесты группам и смотрите, какие темы вызывают больше всего вопросов.</p>
    <div class="actions">
      <a class="button" href="?page=login">Войти ${icon("arrow")}</a>
      <a class="button secondary" href="?page=register">Создать аккаунт</a>
    </div>
    </div>
    <div class="showcase" id="demo"><div id="demo-view">${demoView("teacher")}</div></div>
  </section>
  <section id="features"><h2>Одно пространство для всей группы</h2>
  <div class="audience">${[
    [
      "teacher",
      "Преподавателю",
      "Собирайте тесты из банка вопросов, приглашайте студентов по QR-коду и скачивайте ведомости в PDF или Excel.",
    ],
    [
      "student",
      "Студенту",
      "Планируйте сдачи по календарю, отслеживайте оценки и тренируйтесь на своих ошибках.",
    ],
    [
      "admin",
      "Администратору",
      "Создавайте факультеты и специальности, управляйте доступом и следите за статистикой организации.",
    ],
  ]
    .map(
      ([key, title, copy]) =>
        `<article class="card role-${key}">
          <img src="static/images/role-${key}.svg" alt="" width="320" height="156">
          <h3>${title}</h3><p>${copy}</p>
        </article>`,
    )
    .join("")}</div></section>
  <section id="faq"><h2>Частые вопросы</h2>
  ${[
    [
      "Как присоединиться к группе?",
      "Создайте аккаунт, откройте «Мои группы» и введите код преподавателя.",
    ],
    [
      "Как получить доступ преподавателя?",
      "Попросите администратора учреждения создать аккаунт преподавателя или изменить роль нового аккаунта.",
    ],
    [
      "Когда можно разобрать ответы?",
      "После последней попытки или окончания срока сдачи. Тренировка по ошибкам не влияет на оценку.",
    ],
    [
      "Что показывает демо?",
      "Это интерактивный пример кабинета с вымышленными данными. Переключите роль и наведите курсор на точки графика.",
    ],
  ]
    .map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`)
    .join("")}</section></main>`;
  document.querySelector(".site-footer").innerHTML = `
    <div class="footer-inner">
      <div class="project-info">
        <a class="brand" href="?page=index"><span class="brand-mark" aria-hidden="true"></span>Зачёт</a>
        <p>Платформа для тестирования и анализа успеваемости в учебных группах.</p>
      </div>
      <nav aria-label="О платформе">
        <h3>Платформа</h3>
        <a href="#features">Возможности</a>
        <a href="?page=demo#demo">Демо кабинета</a>
        <a href="#faq">Частые вопросы</a>
      </nav>
      <nav aria-label="Доступ к аккаунту">
        <h3>Аккаунт</h3>
        <a href="?page=login">Войти</a>
        <a href="?page=register">Создать аккаунт</a>
        <a href="?page=recover">Восстановить доступ</a>
      </nav>
      <div class="footer-base">
        <span>© ${new Date().getFullYear()} Зачёт</span>
        <a href="#top">Наверх ↑</a>
      </div>
    </div>`;
  document.body.id = "top";
  const demo = document.querySelector("#demo-view");
  demo.onclick = (e) => {
    const button = e.target.closest("[data-demo]");
    if (!button || button.getAttribute("aria-pressed") === "true") return;
    demo.innerHTML = demoView(button.dataset.demo);
    demo.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  };
  if (page === "demo") {
    document.body.classList.add("demo-page");
    document.querySelector("#demo").scrollIntoView();
  }
}
