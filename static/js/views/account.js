function renderAccount(data, ui) {
  const {
    page,
    session,
    profile,
    profile_fields,
    tests,
    summary,
    activity,
    activity_days,
    activity_today,
    display_name,
    weeks,
    url_for,
  } = data;
  const { escape, local_date, avatar, meter } = ui;
  let html = "";
  if (page == "profile") {
    html += `
    <form class="card fields profile-form" method="post" action="${escape(url_for("account_profile"))}" enctype="multipart/form-data">

      <h2>Личные данные</h2>
      <div class="profile-photo">
        ${avatar(profile, display_name)}
        <div class="fields profile-photo-fields">
          <label>Фото профиля
            <input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="avatar-hint">
            <small id="avatar-hint">JPG, PNG или WebP до 2 МБ. Фото хранится в профиле.</small>
          </label>`;
    if (profile && profile.has_avatar) {
      html += `
            <label class="inline-field"><input type="checkbox" name="remove_avatar" value="1"> Удалить текущее фото</label>`;
    }
    html += `
        </div>
      </div>
      <label>Имя и фамилия <input name="full_name" value="${escape(profile_fields.full_name)}" maxlength="100" autocomplete="name"></label>
      <label>Учебное заведение <input name="institution" value="${escape(profile_fields.institution)}" maxlength="120" autocomplete="organization"></label>
      <label>О себе <textarea name="about" rows="4" maxlength="500">${escape(profile_fields.about)}</textarea></label>
      <button>Сохранить профиль</button>
    </form>
    <section class="card profile-form profile-password" id="password" aria-labelledby="password-title">
      <h2 id="password-title">Смена пароля</h2>

      <form class="fields" method="post" action="${escape(url_for("change_password"))}">

        <label>Текущий пароль <input name="current_password" type="password" autocomplete="current-password" required></label>
        <label>Новый пароль <input name="new_password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
        <label>Повторите новый пароль <input name="confirm_password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
        <small>При смене пароля старый резервный код перестанет действовать. <a href="?page=settings">Настройки восстановления</a></small><button>Изменить пароль</button>
      </form>
    </section>`;
  } else if (page == "account" && session.role == "student") {
    html += `
    ${studentProgress(data)}
    <div class="student-account-grid">
      <section class="card activity-calendar" id="activity" aria-labelledby="activity-title">
        <div class="row activity-heading">
          <h2 id="activity-title">Учебная активность</h2>
          <span>${escape(activity_days[0][0].strftime("%d.%m"))}–${escape(activity_today.strftime("%d.%m"))}</span>
        </div>
        <table aria-labelledby="activity-title">
          <thead>
            <tr>`;
    for (const weekday of ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]) {
      html += `
                <th scope="col">${escape(weekday)}</th>`;
    }
    html += `
            </tr>
          </thead>
          <tbody>`;
    for (const week of weeks) {
      html += `
              <tr>`;
      for (const [date, count] of week) {
        html += `
                  <td>`;
        if (date <= activity_today) {
          html += `
                      <time datetime="${escape(date)}" class="activity-day`;
          if (count) {
            html += ` activity-day-complete`;
          }
          html += `"`;
          if (date == activity_today) {
            html += ` aria-current="date"`;
          }
          html += ` title="${escape(date.strftime("%d.%m.%Y"))} · Завершено тестов: ${escape(count)}">
                        <span aria-hidden="true">${escape(date.day)}</span>
                        <span class="visually-hidden">${escape(date.strftime("%d.%m.%Y"))} · Завершено тестов: ${escape(count)}</span>
                      </time>`;
        } else {
          html += `
                      <span class="activity-day activity-day-future" aria-hidden="true">${escape(date.day)}</span>`;
        }
        html += `
                  </td>`;
      }
      html += `
              </tr>`;
    }
    html += `
          </tbody>
        </table>
        <p class="activity-legend">Отмечены дни, в которые вы завершили тест.</p>
      </section>
      <div class="profile-aside">
        <section class="card profile-summary" aria-labelledby="summary-title">
          <h2 id="summary-title">Успеваемость</h2>
          <dl>`;
    for (const [label, value] of summary) {
      html += `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`;
    }
    html += `
          </dl>
        </section>`;
    if (profile && profile.about) {
      html += `
          <section class="card profile-about">
            <h2>О себе</h2>
            <p>${escape(profile.about)}</p>
          </section>`;
    }
    html += `
      </div>
      <section class="card profile-history" id="history" aria-labelledby="history-title">
        ${progressChart(
          activity.filter((a) => !a.pending),
          escape,
        )}
        <div class="row">
          <h2 id="history-title">История тестов</h2>
          <a href="${escape(url_for("student"))}">К тестам</a>
        </div>`;
    for (const item of activity) {
      const rate = percent(item);
      html += `
          <article class="profile-attempt">
            <div class="row">
              <div>
                <h3>${escape(item.title)}</h3>
                <p><time datetime="${escape(item.submitted_at)}">${local_date(item.submitted_at)}</time> · ${escape(item.score)} из ${escape(item.total)} · Попытка ${item.attempt_no} · ${item.pending ? "На проверке" : "Оценка " + grade(item)}</p>
              </div>
              <a class="button secondary" href="${escape(url_for("result", { attempt_id: item.id }))}" aria-label="Разбор — ${escape(item.title)}">Разбор</a>
            </div>
            <div class="profile-attempt-score">
              ${meter(rate, 100, "Результат: " + item.title)}
              <strong>${escape(rate.toLocaleString("ru"))}%</strong>
            </div>
          </article>`;
    }
    if (!activity.length) {
      html += `
          <p class="profile-history-empty">Здесь появятся результаты пройденных тестов.</p>`;
    }
    html += `
      </section>
    </div>`;
  } else if (session.role === "admin") {
    html += '<a class="button" href="?page=admin">Управление организацией</a>';
  } else if (page == "account") {
    html += `
    <section class="metrics" aria-label="Личная статистика">`;
    for (const [label, value] of summary) {
      html += `
        <article class="card metric"><h2>${escape(label)}</h2><strong>${escape(value)}</strong></article>`;
    }
    html += `
    </section>
    <section class="account-tests">
      <h2 class="section-title">Мои тесты</h2>`;
    for (const item of activity) {
      html += `
        <article class="card row">
          <div>
            <h3>${escape(item.title)}</h3>
            <p>${escape(item.archived ? "В архиве" : item.published ? "Попыток: " + item.attempt_count : "Черновик")}</p>
          </div>`;
      if (item.published) {
        html += `
            <a class="button secondary" href="${escape(url_for("results", { test_id: item.id }))}">Ведомость</a>`;
      } else {
        html += `
            <a class="button secondary" href="${escape(url_for("edit_test", { test_id: item.id }))}">${item.archived ? "Открыть" : "Редактировать"}</a>`;
      }
      html += `
        </article>`;
    }
    if (!activity.length) {
      html += `<p class="card">Вы ещё не создали тесты.</p>`;
    }
    html += `
      <a class="button" href="${escape(url_for("teacher"))}">Управление тестами</a>
    </section>`;
  }
  return html;
}
