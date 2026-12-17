async function resizeLogo(file) {
  check(
    file.size <= 2097152 && /^image\/(png|jpeg|webp)$/.test(file.type),
    "Выберите изображение до 2 МБ",
  );
  const img = await createImageBitmap(file);
  const c = document.createElement("canvas");
  c.width = c.height = 192;
  const scale = 192 / Math.max(img.width, img.height);
  const width = img.width * scale,
    height = img.height * scale;
  c.getContext("2d").drawImage(
    img,
    (192 - width) / 2,
    (192 - height) / 2,
    width,
    height,
  );
  img.close();
  return c.toDataURL("image/png");
}
function searchWorkspace() {
  const items = [];
  for (const a of document.querySelectorAll(".workspace-nav a"))
    items.push([a.textContent, "Раздел", a.href]);
  for (const t of workspace.all) {
    const href = teacher
      ? url_for("edit_test", { test_id: t.id })
      : t.attempt_id
        ? url_for("result", { attempt_id: t.attempt_id })
        : t.canStart || t.started
          ? url_for("take_test", { test_id: t.id })
          : url_for("student", { q: t.title });
    items.push([
      t.title,
      ["Тест", t.topic, t.folder, t.group_name].filter(Boolean).join(" · "),
      href,
    ]);
  }
  for (const g of db.groups)
    items.push([
      g.name,
      "Группа",
      teacher ? "?page=groups#group-" + g.id : "?page=join#group-" + g.id,
    ]);
  if (teacher)
    for (const u of workspace.students)
      items.push([
        u.username,
        "Студент · " + (u.full_name || ""),
        url_for("analytics", { student: u.id }),
      ]);
  for (const u of db.admin?.members || [])
    items.push([
      u.username,
      "Пользователь · " + (u.full_name || ""),
      "?page=people#member-" + u.id,
    ]);
  const dialog = document.createElement("dialog");
  dialog.className = "finder";
  dialog.setAttribute("aria-label", "Поиск по разделам и материалам");
  dialog.innerHTML = `<div class="finder-head">${icon("search")}<input type="search" autofocus placeholder="Найти в Зачёте" aria-label="Поиск"><button class="secondary" aria-label="Закрыть">Esc</button></div><div class="matches"></div>`;
  document.body.append(dialog);
  const input = dialog.querySelector("input");
  const matches = dialog.querySelector(".matches");
  const button = document.createElement("button");
  button.className = "find-button secondary";
  button.setAttribute("aria-label", "Поиск");
  button.innerHTML = icon("search") + "<span>Поиск</span><kbd>⌘ K</kbd>";
  document.querySelector(".header-actions").prepend(button);
  function paint() {
    const q = input.value.trim().toLowerCase();
    matches.innerHTML =
      items
        .filter(([text, label]) =>
          (text + " " + label).toLowerCase().includes(q),
        )
        .slice(0, 40)
        .map(([text, label, href]) => entry(text, label, "↗", href))
        .join("") || emptyPanel("Совпадений нет");
  }
  input.oninput = paint;
  button.onclick = () => {
    input.value = "";
    paint();
    dialog.showModal();
    input.focus();
  };
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.code === "KeyK") {
      e.preventDefault();
      if (dialog.open) dialog.close();
      else button.click();
    } else if (dialog.open) {
      if (e.key === "Enter" && e.target === input) {
        e.preventDefault();
        matches.querySelector("a")?.click();
      }
      if (["ArrowDown", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        const choices = [input, ...matches.querySelectorAll("a")];
        choices[
          (choices.indexOf(document.activeElement) +
            (e.key === "ArrowDown" ? 1 : -1) +
            choices.length) %
            choices.length
        ].focus();
      }
    }
  });
}
function initProduct() {
  const org = db.organization;
  const brand = document.querySelector(".brand");
  if (org.logo)
    brand.querySelector(".brand-mark").outerHTML =
      `<img width="36" height="36" alt="" src="${encodeText(org.logo)}">`;
  brand.lastElementChild.textContent = org.name;
  brand.title = org.name;
  if (params.get("code") && !user)
    for (const link of document.querySelectorAll(".auth-switch a")) {
      const url = new URL(link.href);
      url.searchParams.set("code", params.get("code"));
      link.href = url.href;
    }
  if (user) {
    const menus = document.querySelectorAll(".action-menu");
    function closeMenus(except) {
      for (const menu of menus) if (menu !== except) menu.open = false;
    }
    document.addEventListener("click", (e) =>
      closeMenus(e.target.closest(".action-menu")),
    );
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMenus();
    });
    searchWorkspace();
    const menu = document.createElement("button");
    menu.innerHTML = icon("menu");
    menu.className = "nav-toggle secondary";
    menu.setAttribute("aria-label", "Открыть меню");
    menu.setAttribute("aria-expanded", "false");
    brand.before(menu);
    menu.onclick = () =>
      menu.setAttribute(
        "aria-expanded",
        document.body.classList.toggle("nav-open"),
      );
    const period = document.querySelector("#insight-period");
    if (period)
      period.onchange = () => {
        const next = new URL(location.href);
        next.searchParams.set("days", period.value);
        location.assign(next);
      };
    const people = document.querySelector("#member-filter");
    if (people)
      people.oninput = () => {
        for (const row of document.querySelectorAll(".member-edit"))
          row.hidden = !row
            .querySelector("summary")
            .textContent.toLowerCase()
            .includes(people.value.trim().toLowerCase());
      };
    if (location.hash.startsWith("#member-")) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) target.open = true;
    }
  }
  function showPoint(e) {
    if (e.target.matches(".line-plot circle"))
      e.target.closest("section").querySelector(".plot-label").textContent =
        e.target.getAttribute("aria-label");
  }
  document.addEventListener("focusin", showPoint);
  document.addEventListener("pointerover", showPoint);
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (
      !a ||
      e.defaultPrevented ||
      e.ctrlKey ||
      e.metaKey ||
      a.pathname !== location.pathname ||
      (a.hash && a.search === location.search)
    )
      return;
    const pending = setTimeout(
      () => document.body.classList.add("navigating"),
      250,
    );
    setTimeout(() => {
      clearTimeout(pending);
      document.body.classList.remove("navigating");
    }, 7000);
  });
}
initProduct();
