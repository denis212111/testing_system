const { check } = require("./runs");

// Отдельная запись для каждой формы. В таблицы теста черновые правки не попадают.
function slot(action, f) {
  if (action === "new") return "new";
  const name = action === "delete" ? "edit" : action;
  return [name, f.test_id, name === "edit" ? f.question_id : ""].join(":");
}
async function saveDraft(sql, user, f) {
  const action = f.fieldset;
  check(["new", "topic", "rename", "settings", "add", "edit"].includes(action));
  const testId = action === "new" ? null : f.test_id;
  if (action !== "new") {
    check(
      (
        await sql(
          "SELECT id FROM tests WHERE id=$1 AND teacher_id=$2 AND NOT published AND NOT archived FOR SHARE",
          testId,
          user.id,
        )
      ).length,
    );
    if (action === "edit")
      check(
        (
          await sql(
            "SELECT id FROM questions WHERE id=$1 AND test_id=$2",
            f.question_id,
            testId,
          )
        ).length,
      );
  }
  if (f.payload === null) return clearDraft(sql, user, action, f);
  check(
    typeof f.payload?.original === "string" &&
      Array.isArray(f.payload.values) &&
      f.payload.values.every(
        (v) => typeof v === "string" || typeof v === "boolean",
      ) &&
      JSON.stringify(f.payload).length <= 24000,
  );
  await sql(
    `INSERT INTO editor_drafts(teacher_id,slot,test_id,payload) VALUES($1,$2,$3,$4)
    ON CONFLICT(teacher_id,slot) DO UPDATE SET payload=excluded.payload`,
    user.id,
    slot(action, f),
    testId,
    f.payload,
  );
}
async function clearDraft(sql, user, action, f) {
  if (action === "publish")
    await sql(
      "DELETE FROM editor_drafts WHERE teacher_id=$1 AND test_id=$2",
      user.id,
      f.test_id,
    );
  else if (
    ["new", "topic", "rename", "settings", "add", "edit", "delete"].includes(
      action,
    )
  )
    await sql(
      "DELETE FROM editor_drafts WHERE teacher_id=$1 AND slot=$2",
      user.id,
      slot(action, f),
    );
}
module.exports = { saveDraft, clearDraft };
