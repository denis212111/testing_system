"use strict";

const app = document.querySelector("#app");
const storageKey = "testing-system-demo:v1";
let tests;
let results = {};
let canSave = true;

try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
  if (saved && typeof saved === "object" && !Array.isArray(saved)) results = saved;
} catch {
  canSave = false;
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(text, className, action) {
  const control = node("button", className, text);
  control.type = "button";
  control.addEventListener("click", action);
  return control;
}

function render(title, content, back = false) {
  const heading = node("h1", "", title);
  heading.tabIndex = -1;
  app.replaceChildren();
  if (back) app.append(button("← К списку тестов", "back", () => showCatalog(true)));
  app.append(heading, ...content);
  return heading;
}

function score(questions, answers) {
  return questions.filter((question, index) => question[2] === answers[index]).length;
}

function showCatalog(focus = false) {
  const grid = node("section", "grid");
  grid.setAttribute("aria-label", "Список тестов");
  for (const [title, questions] of Object.entries(tests)) {
    const answers = results[title];
    const completed = Array.isArray(answers) && answers.length === questions.length;
    const card = node("article", "card");
    card.append(
      node("h2", "", title),
      node("p", "meta", completed ? `Результат: ${score(questions, answers)} из ${questions.length}` : `Вопросов: ${questions.length}`),
      completed
        ? button("Посмотреть результат", "button secondary", () => showResult(title, answers))
        : button("Начать тест", "button", () => takeTest(title)),
    );
    grid.append(card);
  }
  const storageNote = canSave ? "Результаты сохраняются в этом браузере." : "Результаты доступны до закрытия страницы.";
  const heading = render("Учебные тесты", [
    node("p", "intro", `Демоверсия TestingSystem. ${storageNote}`),
    grid,
  ]);
  if (focus) heading.focus();
}

function takeTest(title) {
  const questions = tests[title];
  const form = node("form", "test-form");
  const status = node("p", "progress");
  status.setAttribute("role", "status");
  form.append(status);

  questions.forEach(([prompt, options], index) => {
    const field = node("fieldset", "question");
    field.append(node("legend", "", `${index + 1}. ${prompt}`));
    options.forEach((text, option) => {
      const radio = node("input");
      radio.type = "radio";
      radio.name = `question-${index}`;
      radio.value = option;
      const label = node("label", "choice");
      label.append(radio, node("span", "", text));
      field.append(label);
    });
    form.append(field);
  });

  function updateProgress() {
    const answered = form.querySelectorAll("input:checked").length;
    status.textContent = `Отвечено ${answered} из ${questions.length}`;
  }

  form.addEventListener("change", updateProgress);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const answers = questions.map((_, index) => {
      const option = formData.get(`question-${index}`);
      return option === null ? null : Number(option);
    });
    results[title] = answers;
    if (canSave) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(results));
      } catch {
        canSave = false;
      }
    }
    showResult(title, answers);
  });
  const submit = node("button", "button", "Отправить ответы");
  submit.type = "submit";
  form.append(submit);
  updateProgress();
  render(title, [node("p", "intro", "Выберите один вариант для каждого вопроса."), form], true).focus();
}

function showResult(title, answers) {
  const questions = tests[title];
  const summary = node("section", "result-banner");
  summary.append(
    node("p", "score", `${score(questions, answers)} из ${questions.length} верно`),
    node("p", "meta", canSave ? "Результат сохранён в этом браузере." : "Результат доступен до закрытия страницы."),
    button("Пройти ещё раз", "button secondary", () => takeTest(title)),
  );
  const review = node("section", "review");
  review.setAttribute("aria-label", "Разбор ответов");
  questions.forEach(([prompt, options, correct], index) => {
    const card = node("article", "card");
    const answer = answers[index];
    const selected = options[answer];
    card.append(
      node("h2", "", `${index + 1}. ${prompt}`),
      node("p", answer === correct ? "correct" : "mistake", selected === undefined ? "Вопрос пропущен" : `Ваш ответ: ${selected}`),
    );
    if (answer !== correct) card.append(node("p", "correct", `Правильный ответ: ${options[correct]}`));
    review.append(card);
  });
  render(title, [summary, review], true).focus();
}

fetch("./tests.json")
  .then((response) => {
    if (!response.ok) throw new Error("Не удалось загрузить тесты");
    return response.json();
  })
  .then((data) => {
    tests = data;
    showCatalog();
  })
  .catch(() => render("Учебные тесты", [
    node("p", "intro", "Не удалось загрузить задания. Обновите страницу и попробуйте снова."),
  ]));
