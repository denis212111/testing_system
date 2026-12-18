const grade = Grading.mark;
function scaleText({ scale = [60, 75, 90] }) {
  return `5 от ${scale[2]}%, 4 от ${scale[1]}%, 3 от ${scale[0]}%, 2 ниже ${scale[0]}%`;
}
function progressChart(activity, escape) {
  if (!activity.length) return "";
  const recent = activity.slice(0, 8).reverse();
  return `<section class="trend" aria-label="Динамика результатов">
 <h2>Динамика результатов</h2>
 <p>До 8 последних тестов, от ранних к новым</p>
 ${recent
   .map(
     (
       a,
     ) => `<a href="${escape(url_for("result", { attempt_id: a.id }))}" class="trend-row">
 <span>${escape(a.title)}<small>${escape(formatDate(a.submitted_at))}</small></span>
 <span class="trend-track"><span style="width:${percent(a)}%"></span></span>
 <strong>${percent(a).toLocaleString("ru")}%</strong>
 </a>`,
   )
   .join("")}
 </section>`;
}
