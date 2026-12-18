// Сохраняем только поля редактора. Пароли, профиль и ответы студентов сюда не попадают.
// В прежних формах было три варианта и один select для правильного ответа.
// Переносим правки, только если исходная запись по-прежнему совпадает.
function upgradeDraft(action, draft, form, inputs, original) {
  if (draft?.values?.length !== 5 || inputs.length <= 5) return draft;
  const fields = form.elements;
  const v = draft.values;
  const data = JSON.parse(original);
  const set = (input, value) => {
    data[inputs.indexOf(input)] = value;
  };
  let before;
  if (
    ["add", "edit"].includes(action) &&
    fields.kind.value === "single" &&
    fields.size.value === "3"
  ) {
    const keys = Array.from(fields.correct);
    const labels = Array.from(fields.option).slice(0, 3);
    before = [
      fields.prompt.value,
      ...labels.map((o) => o.value),
      String(keys.findIndex((k) => k.checked)),
    ];
    set(fields.prompt, v[0]);
    labels.forEach((o, i) => set(o, v[i + 1]));
    keys.forEach((k, i) => set(k, String(i) === v[4]));
  } else if (action === "settings" && test.group_ids.length <= 1) {
    const groups = [...form.querySelectorAll("[name=group_ids]")];
    if (v[0] && !groups.some((g) => g.value === v[0])) return draft;
    before = [
      test.group_id || "",
      fields.max_attempts.value,
      fields.duration_minutes.value,
      fields.due_at.value,
      fields.shuffle.checked,
    ];
    groups.forEach((g) => set(g, g.value === v[0]));
    [
      fields.max_attempts,
      fields.duration_minutes,
      fields.due_at,
      fields.shuffle,
    ].forEach((input, i) => set(input, v[i + 1]));
  }
  return before && JSON.stringify(before) === draft.original
    ? { original, values: data }
    : draft;
}

function autosaveDraft(form) {
  const action = form.querySelector('button[name="action"]')?.value || "new";
  if (!["new", "topic", "rename", "settings", "add", "edit"].includes(action))
    return;
  const questionId = form.querySelector('[name="question_id"]')?.value || "";
  const slot =
    action === "new" ? "new" : [action, test.id, questionId].join(":");
  const key = "zachet.draft." + user.id + "." + slot;
  const inputs = [
    ...form.querySelectorAll(
      'input:not([type="hidden"]):not([type="file"]),input[name="image"],select,textarea',
    ),
  ];
  const values = () =>
    inputs.map((i) =>
      ["checkbox", "radio"].includes(i.type) ? i.checked : i.value,
    );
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
      form.restoreFields?.();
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
  draft = upgradeDraft(action, draft, form, inputs, original);
  if (
    draft &&
    draft.original === original &&
    draft.values.length === inputs.length
  ) {
    for (const key of form.querySelectorAll("input[name=correct]"))
      key.type = "checkbox";
    for (const [index, input] of inputs.entries()) {
      if (["checkbox", "radio"].includes(input.type))
        input.checked = draft.values[index];
      else input.value = draft.values[index];
    }
    form.restoreFields?.();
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
