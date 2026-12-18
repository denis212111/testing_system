async function submitForm(form, action) {
  const fields = new FormData(form);
  const f = Object.fromEntries(fields);
  // Кнопка с name="action" может перекрывать свойство form.action.
  const target = new URL(
    form.getAttribute("action") || location.href,
    document.baseURI,
  ).searchParams;
  const endpoint = target.get("page");

  if (endpoint === "logout") {
    for (const editor of document.forms) await editor.flushDraft?.();
    await api("logout", {});
    try {
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith("zachet.draft.") || key.startsWith("zachet.run."))
          sessionStorage.removeItem(key);
    } catch {}
    return go("login");
  }
  if (!user) {
    await api(page, f);
    if (page === "recover")
      return finish("Пароль изменён. Войдите с новым паролем.", "login");
    const invite = params.get("code");
    return invite ? go("join", { code: invite }) : go("index");
  }

  if (form.dataset.command) {
    const command = form.dataset.command;
    if (command === "organization") {
      f.logo = f.remove ? "" : db.organization.logo;
      if (f.file.size) f.logo = await resizeLogo(f.file);
      delete f.file;
    }
    if (f.until_at) f.until_at = new Date(f.until_at).toISOString();
    const result = await api(command, f);
    if (command === "version")
      return finish("Версия восстановлена в черновик", "edit_test", result);
    return finish("Изменения сохранены");
  }
  if (form.id === "issue-code") {
    const { code } = await api("recovery_code", f);
    form.reset();
    document.getElementById("recovery-output").textContent = code;
    return;
  }
  if (form.id === "join-group") {
    const { group } = await api("join", f);
    return finish("Вы в группе «" + group + "»", "index");
  }
  if (form.id === "import-file") {
    const rows = await readQuestions(f.file);
    if (!confirm("Добавить вопросов из файла: " + rows.length + "?")) return;
    await api("import", { test_id: test.id, rows });
    return finish("Добавлено вопросов: " + rows.length);
  }
  if (form.id === "bank-form") {
    await api("from_bank", {
      test_id: f.test_id,
      questions: fields.getAll("questions"),
      saved: fields.getAll("saved"),
    });
    return finish("Вопросы добавлены", "edit_test", { test_id: f.test_id });
  }
  if (page === "reports") return go("reports", { group: f.group });
  if (page === "profile") {
    if (endpoint === "account_profile") {
      if (f.remove_avatar && !confirm("Удалить текущее фото?")) return;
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

      f.avatar = avatar;
    }
    await api(endpoint, f);
    return finish(
      endpoint === "change_password" ? "Пароль изменён" : "Профиль сохранён",
      "account",
    );
  }
  f.test_id = target.get("test_id") || test?.id;
  f.student_id = fields.getAll("student_id");
  f.option = fields.getAll("option");
  if (action === "add" || action === "edit") {
    f.pair = fields.getAll("pair");
    f.correct = fields.getAll("correct");
  }
  if (action === "settings") {
    f.scale = fields.getAll("scale").map(Number);
    f.group_ids = fields.getAll("group_ids");
    if (f.opens_at) f.opens_at = new Date(f.opens_at).toISOString();
  }
  if (f.due_at) f.due_at = new Date(f.due_at).toISOString();
  if (form.id === "new-test") action = "new";
  if (action === "delete" && !confirm("Удалить вопрос из теста?")) return;
  if (action === "members") {
    const group = find(db.groups, f.group_id);
    if (
      group.members.some((id) => !f.student_id.includes(id)) &&
      !confirm("Исключить снятых с выбора студентов из группы?")
    )
      return;
  }
  if (
    action === "publish" &&
    document.querySelector("[data-unsaved]") &&
    !confirm(
      "Есть несохранённые поля. Опубликовать только сохранённую версию теста?",
    )
  )
    return;
  await form.beforeSave?.();
  const result = await api(action, f);
  form.clearDraft?.();
  if (result.attempt_id) return go("result", result);
  if (result.test_id) return finish("Черновик создан", "edit_test", result);
  if (action === "start") return go("take_test", { test_id: f.test_id });
  return finish(
    {
      add: "Вопрос добавлен",
      edit: "Вопрос обновлён",
      delete: "Вопрос удалён",
      create: "Группа создана",
      members: "Состав обновлён",
      publish: "Тест опубликован",
    }[action] || "Изменения сохранены",
  );
}
document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (form.dataset.local !== undefined || form.id === "test-form") return;
  event.preventDefault();
  if (form.dataset.busy) return;
  form.dataset.busy = "1";
  try {
    await submitForm(form, event.submitter?.value);
  } catch (error) {
    toast(error.message, true);
  } finally {
    delete form.dataset.busy;
  }
});
