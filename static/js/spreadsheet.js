const workbookFiles = {
  "xl/worksheets/sheet1.xml":
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="30" customWidth="1" /><col min="2" max="2" width="12" customWidth="1" /><col min="3" max="3" width="12" customWidth="1" /><col min="4" max="4" width="14" customWidth="1" /><col min="5" max="5" width="33" customWidth="1" /><col min="6" max="6" width="12" customWidth="1" /></cols><sheetData><row r="1"><c r="A1" s="1" t="inlineStr"><is><t>Студент</t></is></c><c r="B1" s="1" t="inlineStr"><is><t>Баллы</t></is></c><c r="C1" s="1" t="inlineStr"><is><t>Всего</t></is></c><c r="D1" s="1" t="inlineStr"><is><t>Процент</t></is></c><c r="E1" s="1" t="inlineStr"><is><t>Дата и время (местное время)</t></is></c><c r="F1" s="1" t="inlineStr"><is><t>Оценка</t></is></c><c r="G1" s="1" t="inlineStr"><is><t>Попытка</t></is></c></row></sheetData><autoFilter ref="A1:E1" /></worksheet>',
  "xl/worksheets/sheet2.xml":
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="60" customWidth="1" /><col min="2" max="2" width="22" customWidth="1" /><col min="3" max="3" width="12" customWidth="1" /><col min="4" max="4" width="12" customWidth="1" /><col min="5" max="5" width="12" customWidth="1" /></cols><sheetData><row r="1"><c r="A1" s="1" t="inlineStr"><is><t>Вопрос</t></is></c><c r="B1" s="1" t="inlineStr"><is><t>С ответами в базе</t></is></c><c r="C1" s="1" t="inlineStr"><is><t>Верно</t></is></c><c r="D1" s="1" t="inlineStr"><is><t>Ошибки</t></is></c><c r="E1" s="1" t="inlineStr"><is><t>Пропуски</t></is></c></row></sheetData><autoFilter ref="A1:E1" /></worksheet>',
  "_rels/.rels":
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml" /></Relationships>',
  "xl/workbook.xml":
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Результаты" sheetId="1" r:id="rId1" /><sheet name="По вопросам" sheetId="2" r:id="rId2" /></sheets></workbook>',
  "xl/_rels/workbook.xml.rels":
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml" /><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml" /><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml" /></Relationships>',
  "[Content_Types].xml":
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" /><Default Extension="xml" ContentType="application/xml" /><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" /><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" /><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml" /><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml" /></Types>',
  "xl/styles.xml":
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">\n          <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>\n          <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>\n          <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>\n          <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>\n          <cellXfs count="3">\n            <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>\n            <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>\n            <xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>\n          </cellXfs>\n          <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>\n        </styleSheet>',
};

function downloadSheet(t, attempts, users) {
  const results = attempts.map((a) => [
    find(users, a.student).username,
    a.score,
    a.total,
    a.score / a.total,
    formatDate(a.submitted_at),
    grade(a),
    a.attempt_no,
  ]);
  const questions = t.questions.map((q) => {
    const correct = attempts.filter(
      (a) => a.answers[q.id] === q.options.find((o) => o.correct).id,
    ).length;
    const skipped = attempts.filter((a) => !a.answers[q.id]).length;
    return [
      q.prompt,
      attempts.length,
      correct,
      attempts.length - correct - skipped,
      skipped,
    ];
  });
  const files = { ...workbookFiles };
  for (const [index, rows] of [results, questions].entries()) {
    const path = "xl/worksheets/sheet" + (index + 1) + ".xml";
    const xml = rows
      .map(
        (row, i) =>
          '<row r="' +
          (i + 2) +
          '">' +
          row
            .map((value, j) => {
              const address = String.fromCharCode(65 + j) + (i + 2);
              const cell = '<c r="' + address + '"';
              if (typeof value === "number")
                return (
                  cell +
                  (index === 0 && j === 3 ? ' s="2"' : "") +
                  "><v>" +
                  value +
                  "</v></c>"
                );
              const text = value
                .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
                .replaceAll("&", "&amp;")
                .replaceAll("<", "&lt;")
                .replaceAll(">", "&gt;");
              return cell + ' t="inlineStr"><is><t>' + text + "</t></is></c>";
            })
            .join("") +
          "</row>",
      )
      .join("");
    files[path] = files[path]
      .replace("A1:E1", (index === 0 ? "A1:G" : "A1:E") + (rows.length + 1))
      .replace("</sheetData>", () => xml + "</sheetData>");
  }
  for (const path in files) files[path] = fflate.strToU8(files[path]);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([fflate.zipSync(files)]));
  link.download = t.title + ".xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
