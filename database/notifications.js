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
    FROM (SELECT t.id,t.title,t.published,t.archived,t.group_id,coalesce(e.until_at,t.due_at) due_at,t.published_at
      FROM tests t LEFT JOIN extensions e ON e.test_id=t.id AND e.student_id=$1 WHERE t.published_at<=now() OR t.published_at IS NULL) t CROSS JOIN (VALUES ('new'),('due')) e(kind)
    WHERE published AND NOT archived AND (due_at IS NULL OR due_at>now())
      AND (group_id IS NULL OR EXISTS (SELECT FROM group_students m JOIN test_groups g USING(group_id) WHERE g.test_id=t.id AND m.student_id=$1))
      AND (kind='new' OR due_at<=now()+interval '48 hours')
      AND NOT EXISTS (SELECT FROM attempts a WHERE a.test_id=t.id AND a.student_id=$1)
    UNION ALL SELECT 'graded:'||a.id, t.id::text,t.title,t.due_at,a.id::text,a.submitted_at,'graded'
      FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.student_id=$1 AND NOT a.pending
      AND EXISTS(SELECT FROM student_answers s JOIN questions q ON q.id=s.question_id
        WHERE s.attempt_id=a.id AND q.spec->>'kind'='essay' AND s.response IS NOT NULL)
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
