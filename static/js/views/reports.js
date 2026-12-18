function reviewForm(test, a, escape) {
  const questions = test.questions.filter(
    (q) => !a.question_order || a.question_order.includes(+q.id),
  );
  return `<details><summary>${a.pending ? "Проверить работу" : "Ответы и баллы"}</summary>
    ${questions
      .map((q) => {
        const value = a.answers[q.id];
        const manual = Grading.kind(q) === "essay" && value != null;
        const points = Grading.points(q);
        return `<form class="fields review-form" data-command="assess">
        <input type="hidden" name="attempt_id" value="${a.id}">
        <input type="hidden" name="question_id" value="${q.id}">
        <strong>${escape(q.prompt)}</strong>${attachments(q)}
        <p>${escape(Grading.label(q, value) || "Нет ответа")}</p>
        ${manual ? `<label>Баллы из ${points}<input type="number" min="0" max="${points}" required name="awarded" value="${a.awards[q.id] ?? ""}"></label>` : `<small>Баллы ${a.awards[q.id] ?? (Grading.correct(q, value) ? points : 0)} из ${points}</small>`}
        <label>Комментарий к ответу<textarea name="note" rows="2" maxlength="1000">${escape(a.notes[q.id])}</textarea></label>
        <button>Сохранить проверку</button>
      </form>`;
      })
      .join("")}</details>`;
}

function renderReports(data, ui) {
  const {
    page,
    test_timezone,
    groups,
    group_filter,
    tests,
    test,
    stats,
    attempts,
    question_stats,
    url_for,
  } = data;
  const { escape, local_date, meter } = ui;
  const group = groups.find((g) => g.id === group_filter);
  const pdf = (t) =>
    "/api/report/" + t.id + (group ? "?group=" + group.id : "");
  let html = "";
  if (page == "reports") {
    html += `
    <form class="card reports-filter" method="get" action="${escape(url_for("reports"))}">
      <div>
        <label for="report-group">Учебная группа</label>
        <select id="report-group" name="group">
          <option value="">Все тесты</option>`;
    for (const group of groups) {
      html += `
            <option value="${escape(group.id)}"`;
      if (group_filter == group.id) {
        html += ` selected`;
      }
      html += `>${escape(group.name)}</option>`;
    }
    html += `
          <option value="ungrouped"`;
    if (group_filter == "ungrouped") {
      html += ` selected`;
    }
    html += `>Без группы</option>
        </select>
      </div>
      <button type="submit">Показать</button>
    </form>`;
    if (tests.length) {
      html += `
      <div class="card test-table reports-table">
        <table role="table" aria-label="Ведомости опубликованных тестов">
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">Тест</th>
              <th role="columnheader" scope="col">Попытки</th>
              <th role="columnheader" scope="col">Средний результат</th>
              <th role="columnheader" scope="col">Действия</th>
            </tr>
          </thead>
          <tbody role="rowgroup">`;
      for (const test of tests) {
        const result = stats[test.id];
        html += `
              <tr role="row">
                <th role="rowheader" scope="row">
                  ${escape(test.title)}${test.archived ? " · Архив" : ""}
                  <small class="test-table-topic">`;
        html += escape(test.group_name || "Без группы");
        if (test.topic) {
          html += ` · `;
          html += escape(test.topic);
        }
        html += `</small>
                </th>
                <td role="cell">
                  <span class="report-mobile-label" aria-hidden="true">Попытки</span>
                  ${escape(result ? result.submitted : 0)}
                </td>
                <td role="cell">
                  <span class="report-mobile-label" aria-hidden="true">Средний результат</span>
                  ${escape(result ? result.average_result.toLocaleString("ru") + "%" : "—")}
                </td>
                <td role="cell">
                  <div class="reports-actions">
                    <a class="button secondary" href="${escape(url_for("results", { test_id: test.id, group: group_filter || null }))}" aria-label="Открыть ведомость — ${escape(test.title)}">Открыть</a>
                    <a class="button secondary" href="${escape(url_for("results", { test_id: test.id, format: "xlsx" }))}" aria-label="Скачать Excel — ${escape(test.title)}">Excel</a><a class="button secondary" href="${pdf(test)}">PDF</a>
                  </div>
                </td>
              </tr>`;
      }
      html += `
          </tbody>
        </table>
      </div>`;
    } else {
      html += `
      <p class="card empty-state">${escape(group_filter ? "Нет опубликованных тестов по этому фильтру." : "Опубликованные тесты появятся здесь.")}</p>`;
    }
  } else if (page == "results") {
    html += `
    <div class="row results-header">
      <div><h2>Ведомость результатов${group ? " · " + escape(group.name) : ""}</h2><small>${scaleText(test)} · На проверке ${attempts.filter((a) => a.pending).length}</small></div>
      <div class="actions"><a class="button secondary" href="${escape(url_for("results", { test_id: test.id, format: "xlsx" }))}">Скачать Excel</a><a class="button" href="${pdf(test)}">Скачать PDF</a></div>
    </div>`;
    if (attempts.length) {
      html += `
      <div class="card table">
        <table>
          <thead><tr><th>Студент</th><th>Попытка</th><th>Баллы</th><th>Результат</th><th>Оценка</th><th>Дата и время (${escape(test_timezone.key)})</th></tr></thead>
          <tbody>`;
      for (const attempt of attempts) {
        html += `
            <tr id="attempt-${attempt.id}"><td>${escape(attempt.username)}
            ${reviewForm(test, attempt, escape)}<details><summary>${attempt.feedback ? "Изменить отзыв" : "Комментарий"}</summary>
            <form class="fields feedback-form" method="post" data-command="feedback">
            <input type="hidden" name="attempt_id" value="${attempt.id}">
            <textarea name="feedback" aria-label="Комментарий студенту" maxlength="1000" rows="3">${escape(attempt.feedback)}</textarea><button>Сохранить</button>
            </form></details></td><td>${attempt.attempt_no}</td><td>${escape(attempt.score)} из ${escape(attempt.total)}</td><td>${attempt.pending ? "—" : escape(percent(attempt).toLocaleString("ru")) + "%"}</td><td>${grade(attempt)}</td><td>${local_date(attempt.submitted_at)}</td></tr>`;
      }
      html += `</tbody>
        </table>
      </div>`;
    } else {
      html += `<p>Студенты ещё не прошли тест.</p>`;
    }
    if (attempts.length && question_stats.length) {
      html += `
      <h2 class="section-title">Статистика по вопросам</h2>
      <section class="card">`;
      for (const item of question_stats) {
        html += `
          <article class="question-stat">
            <div class="row"><h3>${escape(item.prompt)}</h3><span class="pill ${escape(item.wrong ? "mistake" : "success")}">Ошибки: ${escape(item.wrong)}</span></div>
            ${meter(item.correct, item.recorded, "Верные ответы: " + item.prompt)}
            <p>Верно: ${escape(item.correct)} из ${escape(item.recorded)} · Пропуски: ${escape(item.skipped)}</p>
          </article>`;
      }
      if (!question_stats.length) {
        html += `<p>Для этих попыток подробные ответы отсутствуют.</p>`;
      }
      html += `
      </section>`;
    }
  }
  return html;
}
