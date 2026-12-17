// Одно событие на публикацию, приближение срока или новую попытку.
async function notifications(sql, user) {
  if (user.role === "admin") return [];
  const events =
    user.role === "teacher"
      ? `
    SELECT 'result:'||a.id AS key, t.id::text test, t.title, u.username, a.submitted_at AS moment, 'result' AS kind
    FROM attempts a JOIN tests t ON t.id=a.test_id JOIN users u ON u.id=a.student_id
    WHERE t.teacher_id=$1`
      : `
    SELECT kind||':'||t.id AS key,t.id::text test,t.title,t.due_at,NULL::text attempt,
      CASE WHEN kind='due' THEN t.due_at-interval '48 hours' ELSE t.published_at END moment,kind
    FROM tests t CROSS JOIN (VALUES ('new'),('due')) e(kind)
    WHERE published AND NOT archived AND (due_at IS NULL OR due_at>now())
      AND (group_id IS NULL OR EXISTS (SELECT FROM group_students m WHERE m.group_id=t.group_id AND student_id=$1))
      AND (kind='new' OR due_at<=now()+interval '48 hours')
      AND NOT EXISTS (SELECT FROM attempts a WHERE a.test_id=t.id AND a.student_id=$1)
    UNION ALL SELECT 'feedback:'||a.id||':'||extract(epoch from a.feedback_at), t.id::text,t.title,t.due_at,a.id::text,a.feedback_at,'feedback'
      FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.student_id=$1 AND a.feedback<>''`;
  return sql(
    `SELECT e.*, r.event_key IS NOT NULL AS seen FROM (${events}) e
    LEFT JOIN notification_reads r ON r.user_id=$1 AND r.event_key=e.key
    ORDER BY seen, moment DESC, key DESC LIMIT 50`,
    user.id,
  );
}
module.exports = notifications;
