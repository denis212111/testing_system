function mountBuilder(root) {
  const form = root.closest("form");
  const { kind, size, image, formula } = form.elements;
  const rows = [...root.querySelectorAll(".option-row")];
  const hints = {
    single: "Отметьте один верный вариант",
    multi: "Отметьте все верные варианты",
    text: "Допустимые ответы без учёта регистра",
    match: "Запишите верные пары",
    order: "Расположите элементы в верном порядке",
    essay: "Ответ проверяет преподаватель",
  };
  function update() {
    const type = kind.value;
    root.querySelector("[data-hint]").textContent = hints[type];
    size.closest("label").hidden = type === "essay";
    size.options[0].disabled = type !== "text";
    if (type !== "text" && +size.value < 2) size.value = "2";
    let chosen = false;
    rows.forEach((row, i) => {
      row.hidden = i >= +size.value || type === "essay";
      const [key, label, pair] = row.querySelectorAll("input");
      pair.disabled = pair.hidden = row.hidden || type !== "match";
      label.disabled = row.hidden;
      key.disabled = key.hidden =
        row.hidden || !["single", "multi"].includes(type);
      key.type = type === "single" ? "radio" : "checkbox";
      if (key.disabled || (chosen && type === "single")) key.checked = false;
      chosen ||= key.checked;
    });
  }
  function preview() {
    const box = root.querySelector(".media-preview");
    box.innerHTML = attachments({
      spec: { image: image.value, formula: formula.value },
    });
    root.querySelector("[data-remove-image]").hidden = !image.value;
    typeset(box);
  }
  root.querySelector("[data-remove-image]").onclick = () => {
    image.value = "";
    preview();
    image.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const upload = root.querySelector('[type="file"]');
  upload.onchange = async () => {
    const file = upload.files[0];
    if (!file) return;
    const submit = form.querySelector("[name=action]");
    submit.disabled = upload.disabled = true;
    try {
      check(
        file.size <= 2097152 && /^image\/(png|jpeg|webp)$/.test(file.type),
        "Выберите JPG, PNG или WebP до 2 МБ",
      );
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, bitmap.width * scale);
      canvas.height = Math.max(1, bitmap.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const data = canvas.toDataURL("image/jpeg", 0.78);
      check(
        data.length < 350000,
        "Слишком детальное изображение. Уменьшите разрешение.",
      );
      image.value = (await api("media", { image: data })).image;
      preview();
      image.dispatchEvent(new Event("input", { bubbles: true }));
    } catch (error) {
      toast(error.message, true);
    } finally {
      upload.value = "";
      submit.disabled = upload.disabled = false;
    }
  };
  kind.oninput = size.oninput = update;
  formula.oninput = preview;
  form.restoreFields = () => {
    update();
    preview();
  };
  form.restoreFields();
}
document.querySelectorAll(".builder").forEach(mountBuilder);
typeset();
