for (const meter of document.querySelectorAll(".meter")) {
  meter.style.setProperty("--level", meter.dataset.level);
  meter.classList.add("meter-ready");
}
