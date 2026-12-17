if (page === "take") {
  const form = document.querySelector("#test-form");
  const button = form.querySelector("button");
  const timer = document.querySelector("#test-timer");
  const status = document.querySelector("#save-status");
  const question = test.questions[0];
  let sending = false;

  form.addEventListener("change", () => {
    if (!sending) button.disabled = !form.querySelector("input:checked");
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const selected = form.querySelector("input:checked");
    if (sending || (question && !selected)) return;
    sending = true;
    button.disabled = true;
    const fieldset = form.querySelector("fieldset");
    if (fieldset) fieldset.disabled = true;
    status.textContent = "Сохраняем ответ…";
    try {
      const result = await api("answer", {
        test_id: test.id,
        attempt_no: run.attempt_no,
        question_id: question?.id,
        option_id: selected?.value,
      });
      if (result.attempt_id) location.replace(url_for("result", result));
      else location.reload();
    } catch (error) {
      sending = false;
      button.disabled = false;
      if (fieldset) fieldset.disabled = false;
      status.textContent =
        error.message + " Если ответ не отправляется, обновите страницу.";
    }
  });
  if (timer) {
    function tick() {
      const left = Math.max(0, Math.ceil((run.end - Date.now()) / 1000));
      timer.value =
        Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
      timer.parentElement.classList.toggle("mistake", left <= 60);
      if (!left && !sending) {
        button.disabled = true;
        status.textContent = "Время истекло. Подводим итоги…";
        location.replace(
          url_for("take_test", { test_id: test.id, expired: run.attempt_no }),
        );
      } else setTimeout(tick, 250);
    }
    tick();
  }
}
