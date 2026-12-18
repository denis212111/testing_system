"use strict";
const formatDate = (value) =>
  new Date(value).toLocaleString("ru", {
    dateStyle: "short",
    timeStyle: "short",
  });
const percent = (a) => Math.round((1000 * a.score) / a.total) / 10;

const stateNode = document.querySelector("#state");
if (!stateNode) {
  document.querySelector("main").textContent =
    "Запустите npm start и откройте http://127.0.0.1:5001";
  throw Error("Требуется сервер");
}
const db = JSON.parse(stateNode.textContent);
stateNode.remove();
const user = db.users.find((u) => u.id === db.userId);
const teacher = user?.role === "teacher";
const params = new URLSearchParams(location.search);
const group_filter = params.get("group") || "";
const selected_topic = params.get("topic") || "";
const find = (list, id) => list.find((x) => x.id === id);
const submittedByTest = new Map();
const firstMineByTest = new Map();
const activeTests = new Set();
for (const row of db.runs) {
  // Сохраняем порядок попыток, заданный сервером.
  if (row.student === user?.id && !firstMineByTest.has(row.test))
    firstMineByTest.set(row.test, row);
  if (row.submitted_at) {
    if (!submittedByTest.has(row.test)) submittedByTest.set(row.test, []);
    submittedByTest.get(row.test).push(row);
  } else activeTests.add(row.test);
}
const visible = db.tests.filter(
  (t) => teacher || (t.assigned && !t.archived) || activeTests.has(t.id),
);
const test = find(visible, params.get("test_id"));
const mine = (t) => firstMineByTest.get(t.id);
const run = test && mine(test);
const closed = (t) => !!t.overdue;
const canStart = (t) =>
  t.assigned && !t.archived && !closed(t) && t.used < t.max_attempts;
function url_for(route, opts = {}) {
  if (route === "account_avatar") return user.avatar;
  const query = new URLSearchParams({ page: route });
  for (const [k, v] of Object.entries(opts)) if (v) query.set(k, v);
  return "?" + query;
}
function go(route, opts) {
  location.assign(url_for(route, opts));
}
const attemptsFor = (t) => submittedByTest.get(t.id) ?? [];
const attempt = db.runs.find(
  (a) =>
    a.student === user?.id &&
    a.id ===
      (params.get("page") === "take_test"
        ? run?.id
        : params.get("attempt_id")) &&
    a.submitted_at,
);
function route() {
  const p = params.get("page");
  if (!user)
    return !p || p === "index"
      ? "landing"
      : ["register", "recover", "demo"].includes(p)
        ? p
        : "login";
  if (p === "account_profile") return "profile";
  if (["account", "settings"].includes(p)) return p;
  if (user.role === "admin")
    return ["people", "structure", "audit"].includes(p) ? p : "admin";
  if (teacher) {
    if (p === "teacher" || location.hash === "#new-test") return "teacher";
    if (p === "calendar") return p;
    if (["groups", "reports", "archive", "bank", "analytics"].includes(p))
      return p;
    if (test && p === "preview" && test.questions.length) return p;
    if (test && p === "edit_test") return "edit";
    if (test?.published && p === "results") return p;
  } else {
    if (["calendar", "join", "favorites", "knowledge"].includes(p)) return p;
    if (
      p === "practice" &&
      attempt &&
      find(db.tests, attempt.test)?.reviewable &&
      !attempt.pending &&
      attempt.score < attempt.total &&
      find(db.tests, attempt.test)?.questions.some(
        (q) =>
          Grading.kind(q) !== "essay" &&
          !Grading.correct(q, attempt.answers[q.id]),
      )
    )
      return p;
    if (test && p === "take_test") {
      if (run && !run.submitted_at) return "take";
      if (attempt && params.get("expired") === String(attempt.attempt_no))
        return "result";
      if (canStart(test)) return "start";
    }
    if (["result", "take_test", "practice"].includes(p) && attempt)
      return "result";
  }
  return teacher ? "overview" : user.role;
}
const page = route();
const titles = {
  landing: "Платформа для учебных групп",
  demo: "Демонстрация",
  overview: "Обзор",
  admin: "Организация",
  people: "Пользователи",
  structure: "Факультеты и специальности",
  audit: "Журнал действий",
  recover: "Восстановление пароля",
  settings: "Настройки",
  calendar: "Календарь заданий",
  knowledge: "Карта знаний",
  join: "Мои группы",
  favorites: "Избранное",
  archive: "Архив тестов",
  bank: "Банк вопросов",
  analytics: "Аналитика групп",
  preview: "Предпросмотр",
  practice: "Работа над ошибками",
  login: "Вход",
  register: "Регистрация",
  account: "Личный кабинет",
  profile: "Редактирование профиля",
  teacher: "Мои тесты",
  student: "Мои тесты",
  groups: "Группы",
  reports: "Ведомости",
  results: "Ведомость · " + test?.title,
  result: attempt?.title,
};
const title = titles[page] || test?.title;
function calendar() {
  const today = new Date();
  const byDay = new Map();
  for (const a of db.runs)
    if (a.submitted_at && a.student === user.id) {
      const key = new Date(a.submitted_at).toLocaleDateString("ru");
      byDay.set(key, (byDay.get(key) || 0) + 1);
    }
  const days = Array.from({ length: 28 }, (_, i) => {
    const date = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + i - 21 - ((today.getDay() + 6) % 7),
    );
    const label = date.toLocaleDateString("ru");
    return [
      Object.assign(date, {
        day: date.getDate(),
        strftime: (f) => (f.includes("%Y") ? label : label.slice(0, 5)),
      }),
      byDay.get(label) || 0,
    ];
  });
  return {
    activity_days: days,
    activity_today: days[21 + ((today.getDay() + 6) % 7)][0],
  };
}
function context() {
  const all = visible.map((t) => {
    const a = mine(t);
    return {
      ...t,
      group_name: db.groups
        .filter((g) => t.group_ids.includes(g.id))
        .map((g) => g.name)
        .join(", "),
      pending: a?.pending,
      attempt_count: attemptsFor(t).length,
      closed: closed(t),
      started: !!a && !a.submitted_at,
      canStart: canStart(t),
      attempt_id: a?.submitted_at && a.id,
      score: a?.score,
      total: a?.total,
    };
  });
  const tests = all.filter((t) =>
    page === "reports"
      ? t.published &&
        (!group_filter ||
          (group_filter === "ungrouped"
            ? !t.group_id
            : t.group_ids.includes(group_filter)))
      : page === "archive"
        ? t.archived
        : page === "favorites"
          ? t.favorite
          : page === "teacher"
            ? !t.archived
            : true,
  );
  const stats = {};
  for (const t of tests) {
    const rows = attemptsFor(t).filter((a) => !a.pending);
    if (rows.length)
      stats[t.id] = {
        submitted: rows.length,
        average_result:
          Math.round(
            rows.reduce((n, a) => n + (1000 * a.score) / a.total, 0) /
              rows.length,
          ) / 10,
      };
  }
  const activity = teacher
    ? all
    : db.runs
        .filter((a) => a.student === user?.id && a.submitted_at)
        .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
  const graded = activity.filter((a) => !a.pending);
  const sum = (k) => graded.reduce((n, a) => n + a[k], 0);
  const summary = teacher
    ? [
        ["Мои тесты", all.length],
        ["Опубликовано", all.filter((t) => t.published).length],
        ["Попыток студентов", sum("attempt_count")],
      ]
    : [
        ["Завершено попыток", activity.length],
        [
          "Средняя оценка",
          graded.length
            ? (
                graded.reduce((sum, a) => sum + grade(a), 0) / graded.length
              ).toLocaleString("ru", { maximumFractionDigits: 2 })
            : "—",
        ],
        ["Набрано баллов", sum("score") + " из " + sum("total")],
        [
          "Общий результат",
          graded.length
            ? percent({ score: sum("score"), total: sum("total") }) + "%"
            : "—",
        ],
      ];
  const attempts = test
    ? attemptsFor(test).map((a) => ({
        ...a,
        username: find(db.users, a.student).username,
      }))
    : [];
  const questions = test?.questions || [];
  const question_stats = (teacher && page === "results" ? questions : []).map(
    (q) => questionStats(q, attempts),
  );
  const resultTest = attempt && find(db.tests, attempt.test);
  const review =
    resultTest?.reviewable && !attempt.pending
      ? (attempt.question_order
          ? attempt.question_order
              .map((id) => find(resultTest.questions, String(id)))
              .filter(Boolean)
          : resultTest.questions
        ).map((q) => {
          const value = attempt.answers[q.id];
          const awarded =
            attempt.awards[q.id] ??
            (Grading.correct(q, value) ? Grading.points(q) : 0);
          return {
            question: q,
            prompt: q.prompt,
            awarded,
            note: attempt.notes[q.id],
            is_correct: awarded === Grading.points(q),
            selected_label: Grading.label(q, value),
            correct_label: Grading.label(q, Grading.solution(q)),
          };
        })
      : [];
  return {
    page,
    title,
    all,
    resultTest,
    bank: db.bank,
    url_for,
    formatDate,
    request: { endpoint: page },
    session: { ...user, user_id: user?.id },
    profile: { ...user, has_avatar: !!user?.avatar },
    profile_fields: user,
    initials: (user?.full_name || user?.username || "")
      .split(/\s+/)
      .map((s) => s[0])
      .join("")
      .slice(0, 2),
    campus: "static/images/campus-notebook.webp",
    test_timezone: { key: Intl.DateTimeFormat().resolvedOptions().timeZone },
    groups: db.groups,
    assigned: db.groups.filter((g) => test?.group_ids.includes(g.id)),
    students: db.users.filter((u) => u.role === "student"),
    sections: [
      [false, "Черновики", "draft-tests"],
      [true, "Опубликованные", "published-tests"],
    ],
    topics: [...new Set(tests.map((t) => t.topic).filter(Boolean))],
    selected_topic,
    group_filter,
    tests,
    test,
    questions,
    available: all.filter(canStart).length,
    completed_count: new Set(activity.map((a) => a.test)).size,
    remaining_ms: run?.end ? run.end - Date.now() : null,
    attempt,
    review,
    accuracy: attempt && percent(attempt),
    stats,
    attempts,
    question_stats,
    summary,
    activity,
    ...calendar(),
  };
}
const workspace = user && context();
if (user) {
  document.body.className = "signed-in-workspace " + user.role + "-workspace";
  if (page === "student") document.body.classList.add("workspace-page");
  if (page === "result") document.body.classList.add("result-page");
  document.querySelector("#logout").hidden = false;
  document.querySelector(".auth-layout").outerHTML = renderWorkspace(workspace);
} else {
  document.querySelector("#logout").remove();
  if (["landing", "demo"].includes(page)) landing();
  if (["register", "recover"].includes(page)) {
    document
      .querySelector("main")
      .replaceChildren(document.getElementById(page).content.cloneNode(true));
  }
}
document.querySelector("#register").remove();
document.querySelector("#recover").remove();
document.title = title + " · Зачёт";
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
document.addEventListener("click", async (e) => {
  const link = e.target.closest("a");
  if (!link || !teacher) return;
  const p = new URL(link.href).searchParams;
  if (p.get("format") !== "xlsx") return;
  e.preventDefault();
  const t = find(visible, p.get("test_id"));
  if (!t?.published) return;
  if (page === "results" && t === test)
    return downloadSheet(t, attemptsFor(t), db.users);
  try {
    const response = await fetch(
      "/api/sheet/" +
        t.id +
        (t.group_ids.includes(group_filter) ? "?group=" + group_filter : ""),
    );
    check(response.ok, "Ведомость недоступна");
    const sheet = await response.json();
    downloadSheet(sheet.test, sheet.attempts, db.users);
  } catch (error) {
    toast(error.message, true);
  }
});

async function api(action, body) {
  const response = await fetch("/api/" + action, {
    method: "POST",
    keepalive: action === "draft",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Ошибка сохранения");
  return result;
}

function check(ok, message) {
  if (!ok) throw Error(message);
}
