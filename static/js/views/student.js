function renderStudent(data, ui) {
  const {
    page,
    title,
    test_timezone,
    topics,
    selected_topic,
    tests,
    test,
    questions,
    available,
    completed_count,
    remaining_ms,
    selections,
    attempt,
    review,
    accuracy,
    url_for,
  } = data;
  const {
    escape,
    campus_image,
    local_date,
    meter,
    topic_filter,
    student_tests,
  } = ui;
  let html = "";
  if (["student", "favorites"].includes(page)) {
    if (page === "student") {
      html += `
    <section class="campus-banner" aria-labelledby="student-tests-title">
      <div class="campus-banner-copy">
        <h1 id="student-tests-title">${escape(title)}</h1>
        <dl class="campus-counts">
          <div><dt>Открыто</dt><dd>${escape(available)}</dd></div>
          <div><dt>Пройдено</dt><dd>${escape(completed_count)}</dd></div>
        </dl>`;
      if (completed_count) {
        html += `
          <a class="campus-results-link" href="${escape(url_for("account"))}">Моя успеваемость <span aria-hidden="true">→</span></a>`;
      }
      html += `
      </div>
      ${campus_image()}
    </section>`;
    }
    html += `
    ${topic_filter(topics, selected_topic)}
    <div id="test-results" data-count="${escape(tests.length)}">`;
    if (tests.length) {
      const pending = tests.filter((t) => !t.attempt_id);
      const open_tests = pending.filter((t) => !t.closed);
      html += `
        ${student_tests(
          open_tests.filter((t) => t.started),
          "В процессе",
          "in-progress",
        )}
        ${student_tests(
          open_tests.filter((t) => !t.started),
          "Доступные",
          "available",
        )}
        ${student_tests(
          tests.filter((t) => t.attempt_id),
          "Пройденные",
          "completed",
        )}
        ${student_tests(
          pending.filter((t) => t.closed),
          "Срок прошёл",
          "closed",
        )}`;
    } else {
      html += `
        <div class="card empty-state">
          <h2>${page === "favorites" ? "Нет избранных тестов" : "Заданий пока нет"}</h2>
          <p>${page === "favorites" ? "Нажмите звезду на карточке в разделе «Мои тесты»." : "Опубликованные для вас тесты появятся здесь."}</p>
        </div>`;
    }
    html += `
    </div>`;
  } else if (page == "start") {
    html += `
    <form class="card fields test-rules" method="post">
      <h2>Правила прохождения</h2>
      <dl class="test-facts">
        <div><dt>Вопросов</dt><dd>${test.question_count}</dd></div>
        <div><dt>Время</dt><dd>${test.duration_minutes ? test.duration_minutes + " мин" : "Без лимита"}</dd></div>
        <div><dt>Срок сдачи</dt><dd>${test.due_at ? local_date(test.due_at) + " (" + escape(test_timezone.key) + ")" : "Без срока"}</dd></div>
      </dl>
      <ol>
        <li>Попытка ${test.used + 1} из ${test.max_attempts}. Она начнётся после нажатия «Начать прохождение».${test.shuffle ? " Порядок вопросов случайный." : ""}</li>
        <li>Выберите один вариант и нажмите «Ответить». До нажатия можно изменить выбор.</li>
        <li>Подтверждённые ответы сохраняются. Вернуться к предыдущему вопросу нельзя.</li>
        ${test.duration_minutes || test.due_at ? `<li>${test.duration_minutes ? "Отсчёт начнётся вместе с попыткой и продолжится, даже если закрыть страницу. " : ""}${test.due_at && test.duration_minutes ? "Если срок сдачи наступит раньше, тест закончится в этот момент. " : ""}Когда время истечёт, зачтутся только подтверждённые ответы.</li>` : ""}
        <li>За верный ответ начисляется 1 балл, за ошибку или пропуск — 0. После последнего ответа вы увидите оценку. Разбор откроется после последней попытки или окончания срока сдачи.</li>
      </ol>
      <p>${gradeScale}</p>
      <input type="hidden" name="attempt_no" value="${test.used + 1}"><button name="action" value="start">Начать прохождение</button>
    </form>`;
  } else if (page == "take") {
    const [question] = questions;
    const count = Object.keys(selections).length;
    const total = test.question_count;
    html += `<form id="test-form" method="post">
      <section class="card test-progress" aria-label="Ход тестирования">
        <div class="row"><strong>${question ? "Вопрос " + (count + 1) + " из " + total : "Все ответы сохранены"}</strong>
        ${remaining_ms != null ? '<span class="pill timer">Осталось <output id="test-timer"></output></span>' : ""}</div>
        <small>Попытка ${test.used + 1} из ${test.max_attempts} · Осталось ответить: ${total - count}</small>
        ${meter(count, total, "Подтверждено ответов", "answer-progress")}
      </section>`;
    if (question) {
      html += `<fieldset class="card"><legend>${escape(question.prompt)}</legend>`;
      for (const option of question.options)
        html += `<label class="choice"><input required type="radio" name="option_id" value="${escape(option.id)}"> ${escape(option.label)}</label>`;
      html += "</fieldset>";
    }
    html += `<div class="row"><button ${question ? "disabled" : ""}>${question ? "Ответить" : "Показать результат"}</button>
    <span>${question && count + 1 === total ? "Последний ответ завершит тест" : ""}</span></div>
    <p id="save-status" role="status"></p></form>`;
  } else if (page == "result") {
    html += `
    <section class="result-record" aria-labelledby="result-title">
      <div class="result-record-copy">
        <p class="result-record-label">Результат теста · Попытка ${attempt.attempt_no} из ${data.resultTest.max_attempts}</p>
        <h1 id="result-title">${escape(title)}</h1>
        <p>${escape(attempt.score)} из ${escape(attempt.total)} правильных ответов</p>
        <p><strong>Оценка ${grade(attempt)}</strong> · ${gradeScale}</p>
        <p class="result-date"><time datetime="${escape(attempt.submitted_at)}">${local_date(attempt.submitted_at)}</time> · ${escape(test_timezone.key)}</p>
      </div>
      <div class="result-mark">
        <strong>${escape(accuracy.toLocaleString("ru"))}%</strong>
        <span>Точность</span>
      </div>
    </section>`;
    if (attempt.feedback)
      html += `<section class="card"><h2>Комментарий преподавателя</h2><p class="feedback-text">${escape(attempt.feedback)}</p><small>${local_date(attempt.feedback_at)}</small></section>`;
    if (!data.resultTest.reviewable) {
      html += `<section class="card"><h2>Разбор пока закрыт</h2>
      <p>Он откроется после последней попытки или окончания срока сдачи. Осталось попыток: ${data.resultTest.max_attempts - data.resultTest.used}.</p>
      ${canStart(data.resultTest) ? `<a class="button" href="?page=take_test&amp;test_id=${attempt.test}">${mine(data.resultTest)?.submitted_at ? "Пройти ещё раз" : "Продолжить тест"}</a>` : ""}
      </section>`;
    }
    if (review.some((a) => !a.is_correct))
      html += `<div class="card row"><div><h2>Работа над ошибками</h2><p>Повторите пропущенные вопросы и неверные ответы. Оценка останется прежней.</p></div><a class="button" href="?page=practice&amp;attempt_id=${attempt.id}">Начать тренировку</a></div>`;
    if (review.length) {
      html += `
      <h2 class="section-title">Разбор ответов</h2>`;
      for (const [index, answer] of review.entries()) {
        html += `
        <article class="card review result-review">`;
        if (answer.is_correct) {
          html += `
            <span class="pill success">Верно</span>`;
        } else if (answer.selected_label == null) {
          html += `
            <span class="pill">Пропущен</span>`;
        } else {
          html += `
            <span class="pill mistake">Ошибка</span>`;
        }
        html += `
          <h3>${escape(index + 1)}. ${escape(answer.prompt)}</h3>
          <p>Ваш ответ: ${escape(answer.selected_label || "нет ответа")}</p>`;
        if (!answer.is_correct) {
          html += `<p><strong>Правильный ответ:</strong> ${escape(answer.correct_label)}</p>`;
        }
        html += `
        </article>`;
      }
    }
  }
  return html;
}
