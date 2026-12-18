let toastTimer;
function toast(message, error = false) {
  let box = document.getElementById("toast");
  if (!box) {
    box = document.createElement("div");
    box.id = "toast";
    document.body.append(box);
  }
  box.setAttribute("role", error ? "alert" : "status");
  box.className = error ? "failed" : "";
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), error ? 7000 : 3500);
}
function finish(message, route, opts) {
  try {
    sessionStorage.setItem("flash", message);
  } catch {}
  if (route) go(route, opts);
  else location.reload();
}
try {
  const flash = sessionStorage.getItem("flash");
  sessionStorage.removeItem("flash");
  if (flash) toast(flash);
} catch {}

document.addEventListener("click", async (event) => {
  const button = event.target.closest(
    "[data-task],[data-clipboard],[data-favorite]",
  );
  if (!button || button.disabled) return;
  const { task, id, clipboard, favorite } = button.dataset;
  const warnings = {
    archive:
      "Перенести в архив? Студенты смогут завершить уже начатые попытки. Результаты останутся в ведомости.",
    rotate: "Сменить код приглашения? Старый код перестанет работать.",
    delete_bank: "Удалить копию из банка вопросов? Тесты не изменятся.",
  };
  if (warnings[task] && !confirm(warnings[task])) return;
  button.disabled = true;
  try {
    if (clipboard) {
      await navigator.clipboard.writeText(clipboard);
      return toast("Код скопирован");
    }
    if (favorite) {
      const t = find(visible, favorite);
      await api("favorite", { test_id: favorite, enabled: !t.favorite });
      t.favorite = !t.favorite;
      if (page === "favorites" && !t.favorite)
        return finish("Тест убран из избранного");
      button.setAttribute("aria-pressed", t.favorite);
      button.textContent = t.favorite ? "★" : "☆";
      button.title = t.favorite ? "Убрать из избранного" : "В избранное";
      return toast(
        t.favorite ? "Тест в избранном" : "Тест убран из избранного",
      );
    }
    const result = await api(task, {
      test_id: id,
      question_id: id,
      group_id: id,
      id,
    });
    if (task === "copy")
      return finish("Создана копия без срока сдачи", "edit_test", result);
    if (task === "save_bank") return toast("Вопрос сохранён в банк");
    if (task === "delete_bank") {
      button.closest(".bank-row").remove();
      document.querySelector("#bank-search").dispatchEvent(new Event("input"));
      return toast("Копия удалена");
    }
    finish(
      {
        rotate: "Код приглашения обновлён",
        archive: "Тест в архиве",
        restore: "Тест возвращён",
      }[task],
    );
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
  }
});

function initNotifications() {
  const { escape } = createComponents({});
  const wrapper = document.createElement("details");
  wrapper.className = "notifications";
  wrapper.innerHTML = `<summary aria-label="Уведомления" title="Уведомления">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="21" height="21">
      <path d="M5 10a7 7 0 0 1 14 0c0 6 2 6 2 7H3c0-1 2-1 2-7M10 20a2.3 2.3 0 0 0 4 0M12 2v1"/></svg>
    <span hidden></span></summary>
    <div class="inbox"><div class="row"><h2>Уведомления</h2><button class="secondary" type="button">Отметить прочитанными</button></div><div class="events"></div></div>`;
  document.querySelector(".header-actions").prepend(wrapper);
  const badge = wrapper.querySelector("span");
  const mark = wrapper.querySelector("button");
  const list = wrapper.querySelector(".events");
  let items = db.notifications;
  function paint() {
    const unread = items.filter((e) => !e.seen).length;
    badge.textContent = unread;
    badge.hidden = mark.hidden = !unread;
    list.innerHTML =
      items
        .map((e) => {
          const text =
            e.kind === "graded"
              ? "Работа проверена"
              : e.kind === "feedback"
                ? "Комментарий преподавателя"
                : e.kind === "result"
                  ? "Новая попытка · " + e.username
                  : e.kind === "due"
                    ? "Сдать до " + formatDate(e.due_at)
                    : "Новый тест";
          return `<a data-key="${escape(e.key)}" class="${e.seen ? "" : "unread"}" href="?page=${e.attempt ? "result&amp;attempt_id=" + e.attempt : (teacher ? "results" : "take_test") + "&amp;test_id=" + e.test}"><small>${escape(text)}</small>${escape(e.title)}</a>`;
        })
        .join("") || "<p>Новых событий пока нет.</p>";
  }
  paint();
  async function markRead(keys) {
    await api("read", { keys });
    for (const e of items) if (keys.includes(e.key)) e.seen = true;
    paint();
  }
  mark.onclick = () =>
    markRead(items.map((e) => e.key)).catch((e) => toast(e.message, true));
  list.addEventListener("click", async (event) => {
    const a = event.target.closest("a");
    if (!a || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    try {
      await markRead([a.dataset.key]);
    } finally {
      location.assign(a.href);
    }
  });
  document.addEventListener("click", (event) => {
    if (!wrapper.contains(event.target)) wrapper.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") wrapper.open = false;
  });
  async function refresh() {
    if (document.hidden) return;
    try {
      const response = await fetch("/api/notifications");
      if (response.ok) {
        items = await response.json();
        paint();
      }
    } catch {
      /* Обновим при следующем подключении. */
    }
  }
  setInterval(refresh, 60000);
  document.addEventListener("visibilitychange", refresh);
}

function initSettings() {
  const theme = document.querySelector("#theme-choice");
  const toggle = document.querySelector(".theme-toggle");
  function sync() {
    theme.value = pageRoot.dataset.theme || "light";
  }
  sync();
  theme.onchange = () => toggle.click();
  toggle.addEventListener("click", () => queueMicrotask(sync));
  for (const name of ["layout", "font", "motion"]) {
    const input = document.getElementById(name + "-choice");
    if (name === "motion")
      input.checked = pageRoot.dataset.motion === "reduced";
    else if (pageRoot.dataset[name]) input.value = pageRoot.dataset[name];
    input.onchange = () => {
      const value =
        name === "motion"
          ? input.checked
            ? "reduced"
            : "normal"
          : input.value;
      pageRoot.dataset[name] = value;
      try {
        localStorage.setItem("zachet." + name, value);
        toast("Настройки сохранены");
      } catch {
        toast("Браузер блокирует сохранение", true);
      }
    };
  }
}
if (user && user.role !== "admin") initNotifications();
if (page === "settings") initSettings();
