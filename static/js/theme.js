const themeKey = "theme";
const pageRoot = document.documentElement;

try {
  for (const name of ["layout", "font", "motion"])
    pageRoot.dataset[name] = localStorage.getItem("zachet." + name) || "";
  if (localStorage.getItem(themeKey) === "dark") {
    pageRoot.dataset.theme = "dark";
  }
} catch {
  // Storage may be unavailable, but the toggle still works for this page.
}

document.addEventListener("DOMContentLoaded", () => {
  const toggle = document.querySelector(".theme-toggle");
  if (!toggle) return;
  toggle.setAttribute(
    "aria-pressed",
    String(pageRoot.dataset.theme === "dark"),
  );
  toggle.hidden = false;

  toggle.addEventListener("click", () => {
    const dark = pageRoot.dataset.theme !== "dark";
    pageRoot.dataset.theme = dark ? "dark" : "light";
    toggle.setAttribute("aria-pressed", String(dark));

    try {
      localStorage.setItem(themeKey, pageRoot.dataset.theme);
    } catch {
      // Keep the selected theme active on the current page.
    }
  });
});
