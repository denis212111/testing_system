if (page === "take") {
  const form = document.querySelector("#test-form");
  const timer = document.querySelector("#test-timer");
  const progress = document.querySelector("#answer-progress");
  form.addEventListener("change", (event) => {
    if (run.end && Date.now() >= run.end) return form.requestSubmit();
    const input = event.target;
    run.answers[input.name.slice(1)] = input.value;
    const status = document.querySelector("#save-status");

    status.textContent = "Сохранение…";
    const answers = { [input.name.slice(1)]: input.value };
    pending = pending
      .then(() => api("save", { test_id: test.id, answers }))
      .then((result) => {
        if (result.attempt_id) return go("result", result);
        status.textContent = "Ответ сохранён";
      })
      .catch(() => {
        status.textContent =
          "Ответ не сохранён. Проверьте соединение и отправьте ответы повторно.";
      });
    progress.value = Object.keys(run.answers).length;
    progress.parentElement.style.setProperty(
      "--level",
      progress.value / progress.max,
    );
    document.querySelector("#answer-count").textContent =
      "Отвечено " + progress.value + " из " + progress.max;
  });
  if (timer) {
    function tick() {
      const left = Math.max(0, Math.ceil((run.end - Date.now()) / 1000));
      timer.value =
        Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
      timer.parentElement.classList.toggle("mistake", left <= 60);
      if (!left) form.requestSubmit();
      else setTimeout(tick, 250);
    }
    tick();
  }
}
