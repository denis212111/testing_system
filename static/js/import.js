const questionHeadings = [
  "Вопрос",
  "Вариант 1",
  "Вариант 2",
  "Вариант 3",
  "Верный вариант",
];
function downloadTemplate() {
  const files = { ...workbookFiles };
  const cells = questionHeadings
    .map(
      (label, i) =>
        `<c r="${"ABCDE"[i]}1" t="inlineStr" s="1"><is><t>${label}</t></is></c>`,
    )
    .join("");
  files["xl/worksheets/sheet1.xml"] =
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>
    <col min="1" max="1" width="55" customWidth="1"/><col min="2" max="5" width="22" customWidth="1"/>
    </cols><sheetData><row r="1">${cells}</row></sheetData></worksheet>`;
  files["xl/workbook.xml"] = files["xl/workbook.xml"]
    .replace("Результаты", "Вопросы")
    .replace(/<sheet name="По вопросам"[^>]+>/, "");
  files["xl/_rels/workbook.xml.rels"] = files[
    "xl/_rels/workbook.xml.rels"
  ].replace(/<Relationship Id="rId2"[^>]+>/, "");
  files["[Content_Types].xml"] = files["[Content_Types].xml"].replace(
    /<Override PartName="\/xl\/worksheets\/sheet2.xml"[^>]+>/,
    "",
  );
  delete files["xl/worksheets/sheet2.xml"];
  for (const path in files) files[path] = fflate.strToU8(files[path]);
  const a = document.createElement("a");
  a.download = "Шаблон вопросов.xlsx";
  a.href = URL.createObjectURL(new Blob([fflate.zipSync(files)]));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function readQuestions(file) {
  check(
    file?.size && file.size <= 2 * 1024 * 1024 && /\.xlsx$/i.test(file.name),
    "Выберите файл .xlsx до 2 МБ",
  );
  const bytes = new Uint8Array(await file.arrayBuffer());
  let entries,
    size = 0;
  try {
    entries = fflate.unzipSync(bytes, {
      filter: (entry) => {
        if (
          !["xl/worksheets/sheet1.xml", "xl/sharedStrings.xml"].includes(
            entry.name,
          )
        )
          return false;
        size += entry.originalSize;
        if (size > 4 * 1024 * 1024) throw Error();
        return true;
      },
    });
  } catch {
    throw Error(
      "Не удалось открыть книгу. Используйте шаблон и проверьте размер файла.",
    );
  }
  function parse(path) {
    check(entries[path], "В книге нет листа с вопросами. Используйте шаблон.");
    const xml = fflate.strFromU8(entries[path]);
    check(!xml.includes("<!DOCTYPE"), "Неподдерживаемый формат XML");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    check(!doc.querySelector("parsererror"), "Повреждённая таблица");
    return doc;
  }
  const strings = entries["xl/sharedStrings.xml"]
    ? [...parse("xl/sharedStrings.xml").querySelectorAll("si")].map(
        (s) => s.textContent,
      )
    : [];
  const result = [];
  let header = false;
  for (const row of parse("xl/worksheets/sheet1.xml").querySelectorAll(
    "sheetData row",
  )) {
    const values = ["", "", "", "", ""];
    for (const cell of row.querySelectorAll("c")) {
      const ref = cell.getAttribute("r") || "";
      if (!/^[A-E]\d+$/.test(ref)) continue;
      check(
        !cell.querySelector("f"),
        "Замените формулу в " + ref + " обычным значением",
      );
      const type = cell.getAttribute("t");
      const raw = cell.querySelector("v")?.textContent || "";
      const value =
        type === "s"
          ? strings[Number(raw)]
          : type === "inlineStr"
            ? cell.querySelector("is")?.textContent
            : raw;
      values["ABCDE".indexOf(ref[0])] = (value || "").trim();
    }
    if (!values.some(Boolean)) continue;
    if (!header) {
      check(
        values.every(
          (v, i) => v.toLowerCase() === questionHeadings[i].toLowerCase(),
        ),
        "Заголовки отличаются от шаблона. Скачайте его в разделе импорта.",
      );
      header = true;
      continue;
    }
    const [prompt, a, b, c, n] = values;
    check(
      prompt &&
        a &&
        b &&
        c &&
        new Set([a, b, c]).size === 3 &&
        /^[1-3]$/.test(n) &&
        prompt.length <= 400 &&
        [a, b, c].every((x) => x.length <= 160),
      "Проверьте строку " +
        row.getAttribute("r") +
        ". Нужны вопрос до 400 символов, три разных варианта до 160 и номер ответа от 1 до 3.",
    );
    result.push({ prompt, option: [a, b, c], correct: String(Number(n) - 1) });
    check(result.length <= 100, "Импортируйте не более 100 вопросов за раз");
  }
  check(result.length, "В книге нет вопросов");
  return result;
}
document
  .querySelector("#template-download")
  ?.addEventListener("click", downloadTemplate);
