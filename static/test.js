const form = document.querySelector("#test-form");
const total = Number(form.dataset.total);
const count = document.querySelector("#answer-count");
const progress = document.querySelector("#answer-progress");
const status = document.querySelector("#save-status");
const timer = document.querySelector("#test-timer");
const deadline = performance.now() + Number(form.dataset.remaining);
const pending = new Map();
let saving = false;
let finishing = false;
let refreshRequired = false;
let retry;

function updateProgress() {
  const answered = form.querySelectorAll('input[type="radio"]:checked').length;
  count.textContent = `Отвечено ${answered} из ${total}`;
  progress.value = answered;
  progress.parentElement.style.setProperty("--level", answered / progress.max);
}

async function saveAnswers() {
  if (saving || finishing || refreshRequired || pending.size === 0) return;
  saving = true;
  clearTimeout(retry);
  retry = undefined;

  const changed = [...pending];
  const body = new URLSearchParams(changed);
  body.set("csrf", form.elements.csrf.value);
  body.set("action", "save");
  status.textContent = "Сохранение…";

  try {
    const response = await fetch(form.action, { method: "POST", body });
    if (response.status === 400) {
      refreshRequired = true;
      status.textContent = "Последние ответы не сохранены. Откройте тест заново.";
      return;
    }
    if (!response.ok || response.redirected) throw new Error("Сохранение не удалось");
    const data = await response.json();
    if (data.result) {
      finishing = true;
      window.location.assign(data.result);
      return;
    }
    for (const [name, value] of changed) {
      if (pending.get(name) === value) pending.delete(name);
    }
    status.textContent = "Ответы сохранены";
  } catch {
    status.textContent = "Ответы ещё не сохранены. Повторяем отправку…";
    retry = setTimeout(saveAnswers, 1500);
  } finally {
    saving = false;
    if (!retry && pending.size) void saveAnswers();
  }
}

function updateTimer() {
  const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
  const hours = Math.floor(left / 3600);
  const minutes = String(Math.floor(left / 60) % 60).padStart(2, "0");
  const seconds = String(left % 60).padStart(2, "0");
  timer.value = hours ? `${hours} ч ${minutes} мин` : `${minutes}:${seconds}`;
  timer.parentElement.classList.toggle("mistake", left <= 60);
  if (left === 0 && !finishing) form.requestSubmit();
}

form.addEventListener("change", (event) => {
  if (event.target.type !== "radio") return;
  updateProgress();
  pending.set(event.target.name, event.target.value);
  void saveAnswers();
});

form.addEventListener("submit", (event) => {
  if (finishing) {
    event.preventDefault();
    return;
  }
  finishing = true;
  status.textContent = "Отправляем тест…";
});

updateProgress();
if (timer) {
  updateTimer();
  const clock = setInterval(() => {
    if (finishing) clearInterval(clock);
    else updateTimer();
  }, 250);
}
