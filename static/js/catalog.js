function initCatalog() {
  const input = document.querySelector("#catalog-search");
  const folder = document.querySelector("#folder-filter");
  if (folder) {
    if ([...folder.options].some((o) => o.value === params.get("folder")))
      folder.value = params.get("folder");
    folder.onchange = update;
  }
  const select = document.querySelector("#catalog-sort");
  const links = [...document.querySelectorAll("[data-topic]")];
  const sections = [...document.querySelectorAll("#test-results > section")];
  let topic = links.some((a) => a.dataset.topic === selected_topic)
    ? selected_topic
    : "";
  input.value = params.get("q") || "";
  if ([...select.options].some((o) => o.value === params.get("sort")))
    select.value = params.get("sort");
  const byId = new Map(workspace.tests.map((t) => [t.id, t]));
  const deadline = (t) => (t.due_at ? Date.parse(t.due_at) : Infinity);
  const sorters = {
    recent: (a, b) =>
      Date.parse(b.published_at) - Date.parse(a.published_at) || b.id - a.id,
    old: (a, b) =>
      Date.parse(a.published_at) - Date.parse(b.published_at) || a.id - b.id,
    name: (a, b) => a.title.localeCompare(b.title, "ru", { numeric: true }),
    due: (a, b) => deadline(a) - deadline(b) || a.id - b.id,
  };
  function update() {
    const query = input.value.toLowerCase().trim();
    let count = 0;
    for (const a of links) {
      if (a.dataset.topic === topic) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
    for (const section of sections) {
      const rows = [...section.querySelectorAll("[data-test]")].map((node) => ({
        node,
        t: byId.get(node.dataset.test),
      }));
      let total = 0;
      for (const { node, t } of rows.sort((a, b) =>
        sorters[select.value](a.t, b.t),
      )) {
        node.hidden = !!(
          (folder?.value &&
            folder.value !== (t.folder ? "+" + t.folder : "-")) ||
          (topic && t.topic !== topic) ||
          ![t.title, t.topic, t.group_name]
            .join(" ")
            .toLowerCase()
            .includes(query)
        );
        node.parentNode.append(node);
        if (!node.hidden) total++;
      }
      section.querySelector(".section-count").textContent = total;
      section.hidden = total === 0 && !!(topic || query || folder?.value);
      count += total;
    }
    document.querySelector("#no-matches").hidden =
      !!count || !(query || topic || folder?.value);
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({
      topic,
      q: input.value,
      folder: folder?.value,
      sort: select.value === "recent" ? "" : select.value,
    })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history.replaceState(null, "", url);
  }
  for (const a of links)
    a.onclick = (event) => {
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      topic = a.dataset.topic;
      update();
    };
  input.oninput = select.onchange = update;
  document.querySelector("#reset-search").onclick = () => {
    if (folder) folder.value = "";
    topic = input.value = "";
    select.value = "recent";
    update();
  };
  update();
}
function initBank() {
  const input = document.querySelector("#bank-search");
  const button = document.querySelector("#bank-add");
  const form = document.querySelector("#bank-form");
  function update() {
    const query = input.value.trim().toLowerCase();
    const rows = [...form.querySelectorAll(".bank-row")];
    for (const row of rows)
      row.hidden = !row
        .querySelector("label")
        .textContent.toLowerCase()
        .includes(query);
    document.querySelector("#bank-empty").hidden = rows.some(
      (row) => !row.hidden,
    );
    if (button) {
      const count = form.querySelectorAll(":checked[type=checkbox]").length;
      button.disabled = !count;
      button.textContent = "Добавить выбранные (" + count + ")";
    }
  }
  form.oninput = update;
  update();
}

function initPlanner() {
  const target = document.getElementById("planner");
  const today = new Date();
  const { escape } = createComponents({});
  const items = visible
    .filter((t) => t.due_at && !t.archived)
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const monthOf = (d) => d.getFullYear() * 12 + d.getMonth();
  const dates = items.map((t) => new Date(t.due_at));
  let month = monthOf(today),
    selected = 0;
  function paint() {
    const first = new Date(Math.floor(month / 12), month % 12, 1);
    const last = new Date(
      first.getFullYear(),
      first.getMonth() + 1,
      0,
    ).getDate();
    const matches = items.filter((t, i) => monthOf(dates[i]) === month);
    const list = matches.filter(
      (t) => !selected || new Date(t.due_at).getDate() === selected,
    );
    const cells = Array.from({ length: last }, (_, i) => {
      const day = i + 1;
      const count = matches.filter(
        (t) => new Date(t.due_at).getDate() === day,
      ).length;
      return `<button data-day="${day}" class="${count ? "has-due" : ""}" aria-pressed="${selected === day}" ${today.getDate() === day && month === monthOf(today) ? 'aria-current="date"' : ""} aria-label="${day}, сроков: ${count}">${day}</button>`;
    });
    target.innerHTML = `<section class="card"><div class="row">
      <button class="secondary" data-step="-1" aria-label="Предыдущий месяц">←</button>
      <h2>${first.toLocaleDateString("ru", { month: "long", year: "numeric" })}</h2>
      <button class="secondary" data-step="1" aria-label="Следующий месяц">→</button></div>
      <div class="month-grid">${"Пн Вт Ср Чт Пт Сб Вс"
        .split(" ")
        .map((d) => "<span>" + d + "</span>")
        .join("")}
      ${"<i></i>".repeat((first.getDay() + 6) % 7)}${cells.join("")}</div>
      <div class="row"><small>Точкой отмечен день сдачи</small><button class="secondary" data-step="0">Сегодня</button></div></section>
      <section class="card"><div class="row"><h2>${selected ? "Задания на " + selected + " число" : "Сроки в этом месяце"}</h2>
      ${selected ? '<button class="secondary" data-day="0">Весь месяц</button>' : ""}</div>
      ${
        list
          .map((t) => {
            const a = mine(t);
            const link = teacher
              ? url_for(t.published ? "results" : "edit_test", {
                  test_id: t.id,
                })
              : a?.submitted_at
                ? url_for("result", { attempt_id: a.id })
                : !closed(t)
                  ? url_for("take_test", { test_id: t.id })
                  : null;
            return `<article class="row deadline"><div><strong>${escape(t.title)}${teacher && !t.published ? " · Черновик" : ""}</strong><small>До ${formatDate(t.due_at)}</small></div>
        ${link ? `<a href="${escape(link)}">${a?.submitted_at ? "Результат" : a ? "Продолжить" : "Открыть"}</a>` : "Срок прошёл"}</article>`;
          })
          .join("") || "<p>Нет заданий со сроком сдачи.</p>"
      }</section>`;
  }
  target.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.step !== undefined) {
      const step = Number(b.dataset.step);
      month = step ? month + step : monthOf(today);
      selected = step ? 0 : today.getDate();
    } else
      selected = selected === Number(b.dataset.day) ? 0 : Number(b.dataset.day);
    paint();
  };
  paint();
}
if (document.querySelector("#catalog-tools")) initCatalog();
if (page === "bank") initBank();
if (page === "calendar") initPlanner();
