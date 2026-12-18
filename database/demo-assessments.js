// Эти задания создаются только при явной инициализации пустой демобазы.
const teacherAction = require("./teacher");

module.exports = async function demoAssessments(sql) {
  const [teacher] = await sql("SELECT id FROM users WHERE username='teacher'");
  const teach = (action, body) => teacherAction(sql, teacher, action, body);
  async function example(title, topic, settings, rows) {
    const test = await teach("new", { title, topic });
    await teach("settings", { ...test, ...settings });
    await teach("import", { ...test, rows });
    await teach("publish", test);
  }
  await example(
    "Веб-разработка · Практикум",
    "Веб-разработка",
    { scale: [50, 70, 90] },
    [
      {
        prompt: "Какой тег задаёт самый важный заголовок страницы?",
        option: ["<title>", "<h1>", "<head>", "<header>"],
        correct: "1",
        skill: "HTML",
      },
      {
        kind: "multi",
        prompt: "Какие свойства CSS задают отступы внутри и снаружи блока?",
        option: ["padding", "color", "margin", "opacity"],
        correct: ["0", "2"],
        points: 2,
        skill: "CSS",
        explanation: "padding задаёт внутренние отступы, margin — внешние.",
      },
      {
        kind: "match",
        prompt: "Соедините технологию с её основной задачей в браузере.",
        option: ["HTML", "CSS", "JavaScript"],
        pair: ["Структура страницы", "Оформление", "Программная логика"],
        points: 2,
        skill: "Устройство страницы",
      },
      {
        kind: "order",
        prompt:
          "Восстановите порядок действий при обработке обычного запроса к серверу.",
        option: [
          "Браузер отправляет запрос",
          "Сервер получает запрос",
          "Сервер отправляет ответ",
          "Браузер получает ответ",
        ],
        points: 2,
        skill: "HTTP",
      },
      {
        kind: "text",
        prompt: "Как называется атрибут тега img с альтернативным текстом?",
        option: ["alt"],
        skill: "HTML",
      },
      {
        kind: "essay",
        prompt:
          "Почему важно сохранить возможность пользоваться формой с клавиатуры? Приведите пример проверки.",
        points: 2,
        skill: "Доступность",
        explanation:
          "Попробуйте пройти форму клавишей Tab, выбрать вариант и отправить ответ без мыши.",
      },
    ],
  );
  const items = [
    [2, "3x + 4 = 19", "5"],
    [2, "2(x - 3) = 8", "7"],
    [2, "5x - 6 = 9", "3"],
    [1, "x + 2 = 9", "7"],
    [1, "4x = 24", "6"],
    [1, "x - 8 = 2", "10"],
    [3, "5(x - 2) = 3x + 8", "9"],
    [3, "4(x+1) = 2(x+6)", "4"],
    [3, "7x - 3 = 4(x+3)", "5"],
  ];
  await example(
    "Уравнения · Адаптивный тест",
    "Алгебра",
    { adaptive: true, sample: 4 },
    items.map(([difficulty, formula, answer]) => ({
      kind: "text",
      difficulty,
      formula,
      option: [answer],
      prompt: "Найдите x. Введите только число.",
      skill: "Линейные уравнения",
    })),
  );
};
