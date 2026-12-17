const { transaction } = require("../database/db");
const PDFDocument = require("pdfkit");

module.exports = (current) => async (req, res) => {
  const report = await transaction(async (sql) => {
    const user = await current(sql, req);
    if (user?.role !== "teacher") return;
    const [test] = await sql(
      `SELECT t.title,g.name AS class,o.name
      FROM tests t LEFT JOIN study_groups g ON g.id=t.group_id CROSS JOIN organization o
      WHERE t.teacher_id=$1 AND t.id::text=$2 AND published`,
      user.id,
      req.params.id,
    );
    if (!test) return;
    const rows = await sql(
      `SELECT username,attempt_no,score,total,submitted_at
      FROM attempts JOIN users ON student_id=users.id WHERE test_id=$1
      ORDER BY username,attempt_no`,
      req.params.id,
    );
    return { test, rows, author: user.username };
  });
  if (!report) return res.sendStatus(404);
  const { test, rows, author } = report;
  const doc = new PDFDocument({
    size: "A4",
    margin: 36,
    info: { Title: test.title },
  });
  doc.registerFont(
    "regular",
    require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf"),
  );
  doc.registerFont(
    "bold",
    require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf"),
  );
  res.attachment("zachet-" + req.params.id + ".pdf");
  doc.pipe(res);
  const ink = "#172439",
    accent = "#5047c6";
  const x = [42, 217, 279, 343, 407, 470, 558];
  function line(items, y, header = false, height = 22) {
    doc
      .font(header ? "bold" : "regular")
      .fontSize(9)
      .fillColor(header ? "white" : ink);
    items.forEach((v, i) =>
      doc.text(String(v), x[i], y, {
        width: x[i + 1] - x[i] - 5,
        height,
        ellipsis: true,
      }),
    );
  }
  const average = rows.length
    ? (
        (100 * rows.reduce((s, r) => s + r.score / r.total, 0)) /
        rows.length
      ).toFixed(1) + "%"
    : "—";
  let y = 0,
    num = 0;
  function heading() {
    if (num++) doc.addPage();
    doc.rect(0, 0, doc.page.width, doc.page.height).fill("white");
    doc
      .fillColor(accent)
      .font("bold")
      .fontSize(11)
      .text(test.name + "   /   Ведомость", 36, 40, { width: 520 });
    doc
      .fillColor(ink)
      .fontSize(17)
      .text(test.title, 36, doc.y + 12, { width: 520 });
    doc
      .font("regular")
      .fontSize(10)
      .text(
        [
          test.class || "Все студенты",
          author,
          "Попыток: " + rows.length,
          "Средний результат: " + average,
        ].join("   ·   "),
        36,
        doc.y + 10,
      );
    y = doc.y + 18;
    doc.roundedRect(36, y, 523, 26, 4).fill(accent);
    line(
      ["Студент", "Попытка", "Баллы", "Итог", "Оценка", "Дата"],
      y + 7,
      true,
    );
    y += 28;
    doc
      .fillColor(ink)
      .font("regular")
      .fontSize(9)
      .text(
        "Зачёт    /    " +
          new Date().toLocaleDateString("ru") +
          "                                     Дата сдачи по времени сервера    ·    Стр. " +
          num,
        36,
        785,
      );
  }
  heading();
  for (const [i, r] of rows.entries()) {
    const height = Math.max(
      26,
      doc
        .font("regular")
        .fontSize(9)
        .heightOfString(r.username, { width: 170 }) + 16,
    );
    if (y + height > 770) heading();
    if (!(i % 2)) doc.rect(36, y, 523, height).fill("#f3f5fa");
    const rate = (100 * r.score) / r.total;
    line(
      [
        r.username,
        r.attempt_no,
        r.score + "/" + r.total,
        rate.toFixed(1) + "%",
        rate >= 90 ? 5 : rate >= 75 ? 4 : rate >= 60 ? 3 : 2,
        r.submitted_at.toLocaleDateString("ru"),
      ],
      y + 7,
      false,
      height - 8,
    );
    y += height;
  }
  if (!rows.length)
    doc.fillColor(ink).text("Нет завершённых попыток", 42, y + 10);
  doc.end();
};
