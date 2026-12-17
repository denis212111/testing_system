const thresholds = [
  [90, 5],
  [75, 4],
  [60, 3],
  [0, 2],
];
const gradeScale = "5 от 90%, 4 от 75%, 3 от 60%, 2 ниже 60%";
function grade({ score, total }) {
  return thresholds.find(([min]) => score * 100 >= min * total)[1];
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
 <p>${gradeScale}</p></section>`;
}
