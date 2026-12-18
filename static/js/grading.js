// Общие правила для сервера, предпросмотра, тренировки и отчётов.
const Grading = (() => {
  const kinds = {
    single: "Один ответ",
    multi: "Несколько ответов",
    text: "Короткий ответ",
    match: "Сопоставление",
    order: "Последовательность",
    essay: "Развёрнутый ответ",
  };
  const clean = (s) => s.trim().replace(/\s+/gu, " ").normalize().toLowerCase();
  const kind = (q) => q.spec?.kind || "single";
  const points = (q) => q.spec?.points || 1;
  function solution(q) {
    switch (kind(q)) {
      case "text":
        return q.options.map((o) => o.label);
      case "essay":
        return null;
      case "match":
        return q.spec.pairs;
      case "order":
        return q.options.map((o) => o.label);
      case "multi":
        return q.options.filter((o) => o.correct).map((o) => o.id);
      default:
        return q.options.find((o) => o.correct)?.id;
    }
  }
  function correct(q, value) {
    if (value == null) return false;
    const key = solution(q);
    switch (kind(q)) {
      case "essay":
        return false;
      case "text":
        return key.some((s) => clean(s) === clean(value));
      case "multi":
        return (
          value.length === key.length && key.every((id) => value.includes(id))
        );
      case "order":
      case "match":
        return (
          value.length === key.length && key.every((s, i) => s === value[i])
        );
      default:
        return String(value) === key;
    }
  }
  function label(q, value) {
    if (value == null) return null;
    switch (kind(q)) {
      case "text":
        return Array.isArray(value) ? value.join(" / ") : value;
      case "essay":
        return value;
      case "order":
        return value.map((s) => s || "—").join(" → ");
      case "match":
        return q.options
          .map((o, i) => o.label + " → " + (value[i] || "—"))
          .join(" · ");
      default:
        return q.options
          .filter((o) => [value].flat().includes(o.id))
          .map((o) => o.label)
          .join(", ");
    }
  }
  function mark({ score, total, scale = [60, 75, 90], pending }) {
    if (pending) return "На проверке";
    return 2 + scale.filter((min) => score * 100 >= min * total).length;
  }
  function next(pool, previous, success) {
    const target = previous
      ? (previous.spec.difficulty || 2) + (success ? 1 : -1)
      : 2;
    const distance = (q) => Math.abs((q.spec.difficulty || 2) - target);
    return pool.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
  }
  return { kinds, kind, points, solution, correct, label, mark, next, clean };
})();
if (typeof module !== "undefined") module.exports = Grading;
