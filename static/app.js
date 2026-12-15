"use strict";
const key = "zachet.local.v1";
const uid = () => crypto.randomUUID();
const formatDate = (value) =>
  new Date(value).toLocaleString("ru", {
    dateStyle: "short",
    timeStyle: "short",
  });
const percent = (a) => Math.round((1000 * a.score) / a.total) / 10;
const question = ([prompt, labels, correct]) => ({
  id: uid(),
  prompt,
  options: labels.map((label, i) => ({
    id: uid(),
    label,
    correct: i === correct,
  })),
});
function initialData() {
  return {
    users: ["teacher", "student"].map((role) => ({
      id: role,
      username: role,
      role,
    })),
    groups: [],
    runs: [],
    tests: demo.map(([title, topic, questions]) => ({
      id: uid(),
      title,
      topic,
      published: true,
      questions: questions.map(question),
    })),
  };
}
const db = JSON.parse(localStorage.getItem(key)) || initialData();
function save() {
  localStorage.setItem(key, JSON.stringify(db));
}
save();
const user = db.users.find((u) => u.id === sessionStorage.zachetUser);
const teacher = user?.role === "teacher";
const params = new URLSearchParams(location.search);
const group_filter = params.get("group") || "";
const selected_topic = params.get("topic") || "";
const find = (list, id) => list.find((x) => x.id === id);
const visible = db.tests.filter(
  (t) =>
    teacher ||
    (t.published &&
      (!t.group_id || find(db.groups, t.group_id)?.members.includes(user?.id))),
);
const test = find(visible, params.get("test_id"));
const mine = (t) =>
  db.runs.find((a) => a.student === user?.id && a.test === t.id);
const run = test && mine(test);
const closed = (t) => t.due_at && Date.parse(t.due_at) <= Date.now();
function url_for(route, opts = {}) {
  if (route === "account_avatar") return user.avatar;
  const query = new URLSearchParams({ page: route });
  for (const [k, v] of Object.entries(opts)) if (v) query.set(k, v);
  return "?" + query;
}
function go(route, opts) {
  location.assign(url_for(route, opts));
}
function finish(a) {
  const t = find(db.tests, a.test);
  a.submitted_at = new Date(
    Math.min(Date.now(), a.end || Infinity),
  ).toISOString();
  a.total = t.questions.length;
  a.score = t.questions.filter((q) =>
    q.options.some((o) => o.correct && a.answers[q.id] === o.id),
  ).length;
  save();
}
for (const a of db.runs)
  if (!a.submitted_at && a.end && a.end <= Date.now()) finish(a);
const attemptsFor = (t) =>
  db.runs.filter((a) => a.test === t.id && a.submitted_at);
const attempt = db.runs.find(
  (a) =>
    a.student === user?.id &&
    a.id === params.get("attempt_id") &&
    a.submitted_at,
);
function route() {
  const p = params.get("page");
  if (!user) return p === "register" ? p : "login";
  if (p === "account_profile") return "profile";
  if (p === "account") return p;
  if (teacher) {
    if (["groups", "reports"].includes(p)) return p;
    if (test && p === "edit_test") return "edit";
    if (test?.published && p === "results") return p;
  } else {
    if (p === "result" && attempt) return p;
    if (test && p === "take_test" && !closed(test) && !run?.submitted_at)
      return run ? "take" : "start";
  }
  return user.role;
}
const page = route();
const titles = {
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
      db.runs.filter(
        (a) =>
          a.student === user?.id &&
          new Date(a.submitted_at).toLocaleDateString("ru") === label,
      ).length,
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
      group_name: find(db.groups, t.group_id)?.name,
      attempt_count: attemptsFor(t).length,
      closed: closed(t),
      started: !!a,
      attempt_id: a?.submitted_at && a.id,
      score: a?.score,
      total: a?.total,
    };
  });
  const tests = all.filter((t) =>
    page === "reports"
      ? t.published &&
        (!group_filter || (t.group_id || "ungrouped") === group_filter)
      : !selected_topic || t.topic === selected_topic,
  );
  const stats = {};
  for (const t of tests) {
    const rows = attemptsFor(t);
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
  const sum = (k) => activity.reduce((n, a) => n + a[k], 0);
  const summary = teacher
    ? [
        ["Мои тесты", all.length],
        ["Опубликовано", all.filter((t) => t.published).length],
        ["Попыток студентов", sum("attempt_count")],
      ]
    : [
        ["Пройдено тестов", activity.length],
        ["Правильных ответов", sum("score") + " из " + sum("total")],
        [
          "Общий результат",
          activity.length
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
  const question_stats = questions.map((q) => {
    const correct = attempts.filter(
      (a) => a.answers[q.id] === q.options.find((o) => o.correct).id,
    ).length;
    const skipped = attempts.filter((a) => !a.answers[q.id]).length;
    return {
      prompt: q.prompt,
      recorded: attempts.length,
      correct,
      skipped,
      wrong: attempts.length - correct - skipped,
    };
  });
  const review = attempt
    ? find(db.tests, attempt.test).questions.map((q) => {
        const chosen = find(q.options, attempt.answers[q.id]);
        return {
          prompt: q.prompt,
          is_correct: chosen?.correct,
          selected_label: chosen?.label ?? null,
          correct_label: q.options.find((o) => o.correct).label,
        };
      })
    : [];
  return {
    page,
    title,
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
    campus: "static/campus-notebook.webp",
    test_timezone: { key: Intl.DateTimeFormat().resolvedOptions().timeZone },
    groups: db.groups,
    assigned: db.groups.filter((g) => g.id === test?.group_id),
    students: db.users.filter((u) => u.role === "student"),
    sections: [
      [false, "Черновики", "draft-tests"],
      [true, "Опубликованные", "published-tests"],
    ],
    topics: [...new Set(all.map((t) => t.topic).filter(Boolean))],
    selected_topic,
    group_filter,
    tests,
    test,
    questions,
    available: all.filter((t) => !t.closed && !t.attempt_id).length,
    completed_count: activity.length,
    remaining_ms: run?.end ? run.end - Date.now() : null,
    selections: run?.answers || {},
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
if (user) {
  document.body.className = "signed-in-workspace " + user.role + "-workspace";
  if (page === "student") document.body.classList.add("workspace-page");
  if (page === "result") document.body.classList.add("result-page");
  document.querySelector("#logout").hidden = false;
  document.querySelector(".auth-layout").outerHTML = renderWorkspace(context());
} else {
  document.querySelector("#logout").remove();
  if (page === "register") {
    document
      .querySelector("main")
      .replaceChildren(
        document.querySelector("#register").content.cloneNode(true),
      );
  }
}
document.querySelector("#register").remove();
document.title = title + " · Зачёт";
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
window.addEventListener("storage", (e) => {
  if (e.key === key) location.reload();
});
document.addEventListener("click", (e) => {
  const link = e.target.closest("a");
  if (!link || !teacher) return;
  const p = new URL(link.href).searchParams;
  if (p.get("format") === "xlsx") {
    e.preventDefault();
    const t = find(visible, p.get("test_id"));
    downloadSheet(t, attemptsFor(t), db.users);
  }
});

async function digest(password, salt) {
  const bytes = new TextEncoder();
  const material = await crypto.subtle.importKey(
    "raw",
    bytes.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: bytes.encode(salt),
      iterations: 200000,
      hash: "SHA-256",
    },
    material,
    256,
  );
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
async function matches(u, password) {
  if (!u) return false;
  if (u.hash) return u.hash === (await digest(password, u.id));
  return (
    password === (u.role === "teacher" ? "Teacher-demo1" : "Student-demo1")
  );
}
function check(ok, message) {
  if (!ok) throw Error(message);
}
async function submitForm(form, action) {
  const fields = new FormData(form);
  const f = Object.fromEntries(fields);
  const target = new URL(form.action).searchParams;
  const endpoint = target.get("page");
  if (endpoint === "logout") {
    sessionStorage.removeItem("zachetUser");
    return go("login");
  }
  if (!user) {
    const username = f.username.trim();
    let account = db.users.find(
      (u) => u.username.toLowerCase() === username.toLowerCase(),
    );
    if (page === "register") {
      check(username && !account, "Укажите свободный логин");
      check(f.password === f.confirm_password, "Пароли не совпадают");
      account = { id: uid(), username, role: "student" };
      account.hash = await digest(f.password, account.id);
      db.users.push(account);
      save();
    } else
      check(await matches(account, f.password), "Неверный логин или пароль");
    sessionStorage.zachetUser = account.id;
    return go("index");
  }
  if (page === "profile") {
    if (endpoint === "change_password") {
      check(await matches(user, f.current_password), "Неверный текущий пароль");
      check(f.new_password === f.confirm_password, "Пароли не совпадают");
      user.hash = await digest(f.new_password, user.id);
    } else {
      let avatar = f.remove_avatar ? "" : user.avatar;
      if (f.avatar?.size) {
        check(
          f.avatar.size <= 2097152 &&
            /^image\/(jpeg|png|webp)$/.test(f.avatar.type),
          "Выберите JPG, PNG или WebP до 2 МБ",
        );
        const img = await createImageBitmap(f.avatar);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 256;
        const side = Math.min(img.width, img.height);
        canvas
          .getContext("2d")
          .drawImage(
            img,
            (img.width - side) / 2,
            (img.height - side) / 2,
            side,
            side,
            0,
            0,
            256,
            256,
          );
        avatar = canvas.toDataURL("image/jpeg");
      }
      Object.assign(user, {
        avatar,
        full_name: f.full_name.trim(),
        institution: f.institution,
        about: f.about,
      });
    }
    save();
    return go("account");
  }
  if (page === "groups") {
    if (action === "create") {
      const name = f.name.trim();
      check(
        name && !db.groups.some((g) => g.name === name),
        "Укажите уникальное название",
      );
      db.groups.push({ name, id: uid(), members: [] });
    } else find(db.groups, f.group_id).members = fields.getAll("student_id");
  } else if (page === "reports") return go("reports", { group: f.group });
  else if (page === "teacher") {
    check(f.title.trim(), "Введите название");
    const id = uid();
    db.tests.unshift({
      id,
      title: f.title.trim(),
      topic: f.topic.trim(),
      published: false,
      questions: [],
    });
    save();
    return go("edit_test", { test_id: id });
  } else if (page === "edit") {
    check(!test.published || action === "topic", "Тест опубликован");
    const qs = test.questions;
    switch (action) {
      case "topic":
        test.topic = f.topic.trim();
        break;
      case "rename":
        check(f.title.trim(), "Введите название");
        test.title = f.title.trim();
        break;
      case "settings":
        check(!closed(f), "Выберите будущую дату");
        Object.assign(test, {
          group_id: f.group_id,
          duration_minutes: Number(f.duration_minutes),
          due_at: f.due_at,
        });
        break;
      case "delete":
        test.questions = qs.filter((q) => q.id !== f.question_id);
        break;
      case "add":
      case "edit": {
        const labels = fields.getAll("option").map((s) => s.trim());
        check(
          f.prompt.trim() &&
            labels.every(Boolean) &&
            new Set(labels).size === 3,
          "Введите вопрос и три разных ответа",
        );
        const q = question([f.prompt.trim(), labels, Number(f.correct)]);
        if (action === "add") qs.push(q);
        else qs[qs.findIndex((x) => x.id === f.question_id)] = q;
        break;
      }
      case "publish":
        check(qs.length && !closed(test), "Проверьте вопросы и срок сдачи");
        test.published = true;
        break;
    }
  } else if (!teacher && action === "start") {
    const t = find(visible, target.get("test_id"));
    check(t && !closed(t), "Срок сдачи прошёл");
    if (!mine(t)) {
      const end = Math.min(
        t.due_at ? Date.parse(t.due_at) : Infinity,
        t.duration_minutes ? Date.now() + 60000 * t.duration_minutes : Infinity,
      );
      db.runs.push({
        id: uid(),
        student: user.id,
        test: t.id,
        title: t.title,
        answers: {},
        end: isFinite(end) ? end : null,
      });
      save();
    }
    return go("take_test", { test_id: t.id });
  } else if (page === "take") {
    finish(run);
    return go("result", { attempt_id: run.id });
  }
  save();
  location.reload();
}
document.addEventListener("submit", (event) => {
  event.preventDefault();
  submitForm(event.target, event.submitter?.value).catch((error) =>
    alert(error.message),
  );
});
