// Сохраняем только поля редактора. Пароли, профиль и ответы студентов сюда не попадают.
function autosaveDraft(form) {
  const action = form.querySelector('button[name="action"]')?.value || "new";
  if (!["new", "topic", "rename", "settings", "add", "edit"].includes(action))
    return;
  const questionId = form.querySelector('[name="question_id"]')?.value || "";
  const slot =
    action === "new" ? "new" : [action, test.id, questionId].join(":");
  const key = "zachet.draft." + user.id + "." + slot;
  const inputs = [
    ...form.querySelectorAll('input:not([type="hidden"]),select'),
  ];
  const values = () =>
    inputs.map((i) => (i.type === "checkbox" ? i.checked : i.value));
  const original = JSON.stringify(values());
  const message = document.createElement("small");
  message.className = "draft-state";
  message.hidden = true;
  form.append(message);
  function show(text) {
    message.textContent = text + " ";
    message.hidden = false;
    const discard = document.createElement("button");
    discard.type = "button";
    discard.textContent = "Сбросить";
    discard.onclick = () => {
      if (!confirm("Сбросить несохранённые изменения формы?")) return;
      form.reset();
      form.clearDraft();
      queueSave(null);
    };
    message.append(discard);
  }
  let timer,
    pending = Promise.resolve();
  function queueSave(payload) {
    clearTimeout(timer);
    const send = () => {
      pending = pending
        .then(() =>
          api("draft", {
            fieldset: action,
            test_id: test?.id,
            question_id: questionId,
            payload,
          }),
        )
        .then(() => {
          if (
            payload &&
            JSON.stringify(values()) === JSON.stringify(payload.values)
          ) {
            show("Черновик сохранён в аккаунте.");
            try {
              sessionStorage.removeItem(key);
            } catch {}
          }
        })
        .catch(() =>
          show("Не удалось синхронизировать черновик. Проверьте подключение."),
        );
      return pending;
    };
    form.flushDraft = () => {
      clearTimeout(timer);
      form.flushDraft = null;
      return send();
    };
    timer = setTimeout(() => form.flushDraft?.(), 400);
  }
  form.beforeSave = async () => {
    if (form.flushDraft) await form.flushDraft();
    else await pending;
  };
  form.clearDraft = () => {
    try {
      sessionStorage.removeItem(key);
    } catch {}
    message.hidden = true;
    delete form.dataset.unsaved;
  };
  let draft = db.drafts[slot];
  try {
    draft = JSON.parse(sessionStorage.getItem(key)) || draft;
  } catch {}
  if (
    draft &&
    draft.original === original &&
    draft.values.length === inputs.length
  ) {
    for (const [index, input] of inputs.entries()) {
      if (input.type === "checkbox") input.checked = draft.values[index];
      else input.value = draft.values[index];
    }
    form.dataset.unsaved = "true";
    const details = form.closest("details");
    if (details) details.open = true;
    show("Черновик восстановлен. Подтвердите изменения кнопкой формы.");
  }
  form.addEventListener("input", () => {
    if (JSON.stringify(values()) === original) {
      form.clearDraft();
      queueSave(null);
      return;
    }
    const payload = { original, values: values() };
    queueSave(payload);
    form.dataset.unsaved = "true";
    try {
      sessionStorage.setItem(key, JSON.stringify(payload));
      show("Сохраняем черновик…");
    } catch {
      message.textContent = "Не удалось сохранить черновик";
      message.hidden = false;
    }
  });
}
if (page === "teacher") autosaveDraft(document.querySelector("#new-test"));
if (page === "edit" && !test.published && !test.archived) {
  for (const form of document.querySelectorAll(
    "main form:not(#import-file):not([data-command])",
  ))
    autosaveDraft(form);
}

window.addEventListener("pagehide", () => {
  for (const form of document.forms) form.flushDraft?.();
});
