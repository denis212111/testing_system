const glyphs = {
  overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  teacher:
    "M6 3h12a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2 M4 17h16 M8 9l2 2 5-5",
  groups:
    "M2 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1 M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4a3.5 3.5 0 0 1 0 7 M18 14q4 1 4 6",
  bank: "M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4",
  reports: "M3 4H21V20H3z M3 9h18 M3 14h18 M10 9v11",
  analytics: "M4 3v18h17 M8 15v-4 M13 15V5 M18 15V8",
  archive: "M3 4h18v5H3z M5 9v11h14V9 M10 13h4",
  favorites: "M12 3l3 6 6 1-4.5 4.5 1 6-5.5-3-5.5 3 1-6L3 10l6-1z",
  calendar: "M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2 M8 17h2",
  account: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21q0-7 8-7t8 7",
  settings:
    "M3 7h3m5 0h10 M3 17h10m5 0h3 M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  check: "M21 12a9 9 0 1 1-9-9q2 0 4 1 M8 11l4 4 9-10",
  folder: "M3 5h7l2 3h9v12H3z",
  arrow: "M4 12h16 M14 6l6 6-6 6",
  menu: "M3 6h18 M3 12h18 M3 18h18",
};
function icon(key) {
  const alias = {
    knowledge: "analytics",
    student: "teacher",
    join: "groups",
    admin: "overview",
    people: "groups",
    structure: "bank",
    audit: "reports",
  };
  return `<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[alias[key] || key]}"/></svg>`;
}
const encodeText = createComponents({}).escape;
const mean = (rows, fn) =>
  rows.length ? rows.reduce((s, a) => s + fn(a), 0) / rows.length : null;
const pretty = (n, suffix = "") =>
  n == null
    ? "—"
    : n.toLocaleString("ru", { maximumFractionDigits: 1 }) + suffix;
const rateOf = (a) => (100 * a.score) / a.total;
const dayMs = 86400000;
function kpis(items) {
  return `<div class="kpis">${items.map(([label, value, info, key]) => `<article class="card"><div class="metric-icon">${icon(key)}</div><span>${label}</span><strong>${value}</strong><small>${info}</small></article>`).join("")}</div>`;
}
function emptyPanel(text) {
  return `<div class="quiet-empty"><svg width="66" height="48" viewBox="0 0 76 56" aria-hidden="true"><path fill="var(--accent-bg)" d="M1 22Q14-5 41 6T73 35Q68 57 32 53T1 22"/><g stroke="var(--link)" stroke-width="1.6" stroke-linejoin="round"><path fill="var(--surface)" d="M19 11l31 4-4 36-31-4z"/><path fill="var(--surface)" d="M25 14l29-5 6 35-29 5z"/><path d="M33 23l15-3m-14 9 9-2m-8 8 13-2M60 4v6m-3-3h6"/></g></svg><p>${text}</p></div>`;
}
function panel(title, body, more = "") {
  return `<section class="card insight"><header class="row"><h2>${title}</h2>${more}</header>${body}</section>`;
}
function entry(name, caption, value, href = "") {
  return `<${href ? "a" : "div"} class="insight-entry" ${href ? 'href="' + encodeText(href) + '"' : ""}><span>${encodeText(name)}<small>${encodeText(caption)}</small></span><b>${encodeText(value)}</b></${href ? "a" : "div"}>`;
}
function linePlot(points, maximum = 100) {
  if (!points.length) return emptyPanel("График появится после первых сдач.");
  const ticks = maximum === 5 ? [5, 4, 3, 2, 1, 0] : [100, 75, 50, 25, 0];
  const yOf = (value) => 150 - (value / maximum) * 134;
  const span = points.at(-1).time - points[0].time;
  const coords = points.map((p, i) => [
    points.length === 1
      ? 260
      : 32 +
        470 *
          (span ? (p.time - points[0].time) / span : i / (points.length - 1)),
    yOf(p.value),
  ]);
  let previous = -Infinity;
  const labels = coords.map(([x], i) => {
    if (x - previous < 78) return "";
    previous = x;
    return `<text text-anchor="middle" x="${x}" y="174">${points[i].day}</text>`;
  });
  const path = coords.map((x) => x.join(",")).join(" ");
  return `<svg class="line-plot" viewBox="0 0 526 182" role="group" aria-label="График по дням">
  <defs><linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
  ${ticks.map((value) => `<path stroke="var(--line)" stroke-dasharray="4 4" d="M32 ${yOf(value)}H502"/><text x="0" y="${yOf(value) + 4}">${value}</text>`).join("")}
  <polygon fill="url(#wash)" points="${coords[0][0]},150 ${path} ${coords.at(-1)[0]},150"/>
  <polyline fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" points="${path}"/>
  ${coords
    .map(
      (
        [x, y],
        i,
      ) => `<circle tabindex="0" aria-label="${encodeText(points[i].label)}" cx="${x}" cy="${y}" r="4" fill="var(--surface)" stroke="currentColor" stroke-width="2.5"><title>${encodeText(points[i].label)}</title></circle>
  ${labels[i]}`,
    )
    .join("")}</svg>
  <small class="plot-label" aria-live="polite">${encodeText(points.at(-1).label)}</small>`;
}
function trendPanel(rows, student = false) {
  const days = [7, 30, 90].includes(+params.get("days"))
    ? +params.get("days")
    : 30;
  const start = new Date().setHours(0, 0, 0, 0) - (days - 1) * dayMs;
  const during = (n) =>
    rows.filter(
      (r) =>
        Date.parse(r.submitted_at) >= start - n * days * dayMs &&
        Date.parse(r.submitted_at) < start + (1 - n) * days * dayMs,
    );
  const fn = student ? grade : rateOf;
  const current = during(0),
    average = mean(current, fn),
    before = mean(during(1), fn);
  const delta =
    before == null || average == null
      ? "Нет данных для сравнения"
      : (average > before ? "+" : "") +
        pretty(average - before, student ? " балла" : " п. п.") +
        " к предыдущему периоду";
  const grouped = new Map();
  for (const a of current.toSorted((a, b) =>
    a.submitted_at.localeCompare(b.submitted_at),
  )) {
    const day = new Date(a.submitted_at).toLocaleDateString("ru");
    if (!grouped.has(day)) grouped.set(day, []);
    grouped.get(day).push(a);
  }
  const points = Array.from(grouped, ([day, rs]) => {
    const value = mean(rs, fn);
    return {
      time: new Date(rs[0].submitted_at).setHours(0, 0, 0, 0),
      day: day.slice(0, 5),
      value,
      label:
        day +
        " · " +
        pretty(value, student ? "" : "%") +
        " · Попыток: " +
        rs.length,
    };
  });
  return panel(
    student ? "Динамика оценок" : "Успеваемость",
    `<div class="trend-info"><b>${pretty(average, student ? "" : "%")}</b> ${delta}</div>${linePlot(points, student ? 5 : 100)}`,
    `<select id="insight-period" aria-label="Период">${[7, 30, 90].map((d) => `<option value="${d}" ${days === d ? "selected" : ""}>${d} дней</option>`).join("")}</select>`,
  );
}
function topicsPanel(tests, results, student) {
  const topics = new Map();
  for (const t of tests) {
    const topic = t.topic || "Без темы";
    if (!topics.has(topic)) topics.set(topic, []);
    topics.get(topic).push(t.id);
  }
  const rows = Array.from(topics, ([name, ids]) => {
    const rs = results.filter((a) => ids.includes(a.test));
    const passed = new Set(rs.map((a) => a.test)).size;
    return {
      name,
      avg: mean(rs, rateOf),
      progress: (100 * passed) / ids.length,
      count: passed + " из " + ids.length,
    };
  }).sort((a, b) => (a.avg ?? 101) - (b.avg ?? 101));
  return panel(
    student ? "Прогресс по дисциплинам" : "Сложность по темам",
    rows
      .map(
        (r) =>
          `<div class="topic-bar"><div class="row"><strong>${encodeText(r.name)}</strong><small>${student ? r.count + " · " : ""}Средний результат ${pretty(r.avg, "%")}</small></div><progress aria-label="${encodeText(r.name)}" max="100" value="${student ? r.progress : r.avg || 0}"></progress></div>`,
      )
      .join("") || emptyPanel("Здесь появятся темы опубликованных тестов."),
  );
}
function teacherOverview(data, ui) {
  const { all, groups, students } = data;
  const rows = db.runs
    .filter((a) => a.submitted_at && !a.pending)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
  const live = all.filter(
    (t) =>
      t.published &&
      !t.archived &&
      !t.closed &&
      (!t.opens_at || Date.parse(t.opens_at) <= Date.now()),
  );
  const deadlines = live
    .filter((t) => t.due_at)
    .sort((a, b) => a.due_at.localeCompare(b.due_at));
  const people = new Set([
    ...groups.flatMap((g) => g.members),
    ...rows.map((a) => a.student),
  ]);
  const directory = new Map(
    students.map((u) => [u.id, u.full_name || u.username]),
  );
  const name = (id) => directory.get(id) || "Студент";
  const published = all.filter((t) => t.published);
  const student = find(students, params.get("student"));
  if (data.page === "analytics" && student) {
    const own = rows.filter((a) => a.student === student.id);
    return (
      panel(
        encodeText(student.full_name || student.username),
        own
          .map((a) =>
            entry(
              a.title,
              formatDate(a.submitted_at),
              pretty(rateOf(a), "%"),
              url_for("results", { test_id: a.test }) + "#attempt-" + a.id,
            ),
          )
          .join("") || emptyPanel("Пока нет сдач."),
        '<a href="?page=analytics">Все группы</a>',
      ) + trendPanel(own)
    );
  }
  if (data.page === "analytics")
    return (
      trendPanel(rows) +
      topicsPanel(published, rows, false) +
      groupAnalytics(all, groups, ui)
    );
  let required = 0,
    onTime = 0;
  const help = [];
  const extensions = new Map(
    db.extensions.map((e) => [e.test_id + "-" + e.student_id, e.until_at]),
  );
  const pending = db.runs.filter((a) => a.pending);
  for (const t of published) {
    if (t.archived) continue;
    const byStudent = new Map();
    for (const a of attemptsFor(t)) {
      if (!byStudent.has(a.student)) byStudent.set(a.student, []);
      byStudent.get(a.student).push(a);
    }
    const members = t.group_id
      ? new Set(
          groups
            .filter((g) => t.group_ids.includes(g.id))
            .flatMap((g) => g.members),
        )
      : students.map((s) => s.id);
    for (const id of members) {
      const attempts = byStudent.get(id) || [];
      const deadline = extensions.get(t.id + "-" + id) || t.due_at;
      const overdue = deadline && Date.parse(deadline) <= Date.now();
      if (overdue) {
        required++;
        if (attempts.some((r) => r.submitted_at <= deadline)) onTime++;
      }
      if (attempts.length ? attempts.every((a) => grade(a) === 2) : overdue)
        help.push(
          entry(
            name(id),
            t.title,
            attempts.length
              ? pretty(Math.max(...attempts.map(rateOf)), "%")
              : "Нет сдачи",
            attempts.length
              ? url_for("results", { test_id: t.id }) +
                  "#attempt-" +
                  attempts[0].id
              : url_for("analytics", { student: id }),
          ),
        );
    }
  }
  return (
    `<div class="workspace-heading"><div><h1>Обзор</h1><p>${new Date().toLocaleDateString("ru", { weekday: "long", day: "numeric", month: "long" })} · ${encodeText(data.display_name)}</p></div><a class="button" href="?page=teacher#new-test">＋ Создать тест</a></div>` +
    kpis([
      ["Студенты", people.size, "В группах или сдавали тесты", "groups"],
      [
        "Активные тесты",
        live.length,
        "Срок сегодня · " +
          deadlines.filter(
            (t) =>
              new Date(t.due_at).toDateString() === new Date().toDateString(),
          ).length,
        "teacher",
      ],
      [
        "Средний балл",
        pretty(mean(rows, grade)),
        "Попыток · " + rows.length,
        "analytics",
      ],
      [
        "Сдали вовремя",
        required ? pretty((onTime * 100) / required, "%") : "—",
        onTime + " из " + required + " назначений¹",
        "check",
      ],
    ]) +
    (pending.length
      ? panel(
          "На проверке · " + pending.length,
          pending
            .map((a) =>
              entry(
                name(a.student),
                a.title,
                "Проверить →",
                url_for("results", { test_id: a.test }) + "#attempt-" + a.id,
              ),
            )
            .join(""),
        )
      : "") +
    `<div class="insight-grid">${trendPanel(rows)}
    ${panel(
      "Ближайшие сроки",
      deadlines
        .slice(0, 5)
        .map((t) =>
          entry(
            t.title,
            t.group_name || "Все студенты",
            formatDate(t.due_at),
            url_for("results", { test_id: t.id }),
          ),
        )
        .join("") || emptyPanel("Нет заданий с ближайшим сроком."),
      '<a href="?page=calendar">Календарь</a>',
    )}
    ${panel(
      "Последние сдачи",
      rows
        .slice(0, 6)
        .map((a) =>
          entry(
            name(a.student) + " · " + a.title,
            formatDate(a.submitted_at),
            pretty(rateOf(a), "%"),
            url_for("results", { test_id: a.test }) + "#attempt-" + a.id,
          ),
        )
        .join("") || emptyPanel("Студенты ещё не сдавали тесты."),
      '<a href="?page=reports">Ведомости</a>',
    )}
    ${panel("Кому нужна помощь", help.join("") || emptyPanel("Нет пропусков или оценок ниже тройки."))}</div>
    ${groupAnalytics(all, groups, ui)}<small>¹ Для прошедших сроков учитывается текущий состав группы или все студенты для общего теста. Архив исключён.</small>`
  );
}
function studentProgress({ all, activity }) {
  activity = activity.filter((a) => !a.pending);
  const today = all.filter(
    (t) =>
      t.due_at &&
      !t.closed &&
      !t.attempt_id &&
      new Date(t.due_at).toDateString() === new Date().toDateString(),
  );
  const latest = activity.filter(
    (a, i) => activity.findIndex((b) => b.test === a.test) === i,
  );
  const review = latest
    .filter((a) => a.score < a.total)
    .sort((a, b) => rateOf(a) - rateOf(b))
    .slice(0, 4);
  const badges = [
    ["Первый шаг", "Сдать тест", activity.length],
    [
      "Точно в цель",
      "Ответить на всё верно",
      activity.some((a) => a.score === a.total),
    ],
    ["Пятёрка тестов", "Сдать пять разных тестов", latest.length >= 5],
    [
      "Рост",
      "Улучшить результат при пересдаче",
      activity.some((a) =>
        activity.some(
          (b) =>
            a.test === b.test &&
            a.attempt_no > b.attempt_no &&
            rateOf(a) > rateOf(b),
        ),
      ),
    ],
  ];
  return (
    panel(
      "Сегодня нужно выполнить",
      today
        .map((t) =>
          entry(
            t.title,
            t.topic,
            formatDate(t.due_at),
            url_for("take_test", { test_id: t.id }),
          ),
        )
        .join("") || "<p>На сегодня обязательных сдач не осталось.</p>",
      '<a href="?page=calendar">Все сроки</a>',
    ) +
    `<div class="insight-grid">${trendPanel(activity, true)}${panel("Что повторить", review.map((a) => entry(find(db.tests, a.test)?.topic || a.title, a.title + " · " + pretty(rateOf(a), "%"), "Разбор", url_for("result", { attempt_id: a.id }))).join("") || emptyPanel(activity.length ? "В последних сдачах нет ошибок." : "Рекомендации появятся после сдачи."))}</div>` +
    topicsPanel(all, activity, true) +
    panel(
      "Достижения",
      `<div class="badges">${badges.map(([label, info, ok]) => `<div class="${ok ? "earned" : ""}">${icon(ok ? "check" : "favorites")}<b>${label}</b><small>${info} · ${ok ? "Получено" : "Впереди"}</small></div>`).join("")}</div>`,
    )
  );
}
