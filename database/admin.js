const { check } = require("./runs");
const { hash } = require("./db");

async function adminState(sql) {
  return {
    members:
      await sql(`SELECT u.id::text,username,role,disabled,program_id::text,p.full_name
      FROM users u LEFT JOIN profiles p ON p.user_id=u.id ORDER BY username`),
    faculties: await sql("SELECT id::text,name FROM faculties ORDER BY name"),
    programs: await sql(
      "SELECT id::text,name,faculty_id::text FROM programs ORDER BY name",
    ),
    events: await sql(`SELECT actor::text,username,action,target,created_at
      FROM audit_events JOIN users ON actor=users.id ORDER BY audit_events.id DESC LIMIT 200`),
    stats: (
      await sql(`SELECT (SELECT count(*) FROM study_groups) groups,
      (SELECT count(*) FROM tests WHERE published AND NOT archived) tests,
      count(*) attempts,round(avg(score*100.0/total) FILTER(WHERE NOT pending),1) average FROM attempts`)
    )[0],
  };
}

async function adminAction(sql, user, action, f) {
  check(user.role === "admin");
  const name = String(f.name || "").trim();
  if (["organization", "faculty", "program"].includes(action))
    check(name && name.length <= 100, "Укажите название до 100 символов");
  if (action === "organization") {
    check(
      typeof f.logo === "string" &&
        (!f.logo ||
          (f.logo.length <= 350000 &&
            /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(f.logo))),
      "Проверьте логотип",
    );
    await sql(
      "UPDATE organization SET name=$1,logo=$2 WHERE id=1",
      name,
      f.logo,
    );
    return;
  }
  if (action === "faculty") {
    await sql("INSERT INTO faculties(name) VALUES($1)", name);
    return;
  }
  if (action === "program") {
    check(
      (
        await sql(
          "INSERT INTO programs(name,faculty_id) SELECT $1,id FROM faculties WHERE id=$2 RETURNING id",
          name,
          f.faculty_id,
        )
      ).length,
    );
    return;
  }
  check(
    ["enroll", "access"].includes(action) &&
      ["teacher", "student"].includes(f.role),
  );
  if (f.program_id)
    check(
      (await sql("SELECT 1 FROM programs WHERE id=$1", f.program_id)).length,
    );
  if (action === "enroll") {
    check(
      name &&
        name.length <= 80 &&
        typeof f.password === "string" &&
        f.password.length >= 8 &&
        f.password.length <= 128,
      "Проверьте логин и пароль",
    );
    check(
      !(await sql("SELECT id FROM users WHERE lower(username)=lower($1)", name))
        .length,
      "Логин занят",
    );
    await sql(
      "INSERT INTO users(username,password_hash,role,program_id) VALUES($1,$2,$3,$4)",
      name,
      await hash(f.password),
      f.role,
      f.program_id || null,
    );
    return;
  }
  const [member] = await sql(
    "SELECT * FROM users WHERE id=$1 AND role<>'admin' FOR UPDATE",
    f.member_id,
  );
  check(member);
  if (member.role !== f.role) {
    // Teacher and student records have different visibility rules.
    const linked = await sql(
      `SELECT 1 WHERE EXISTS(SELECT FROM tests WHERE teacher_id=$1)
      OR EXISTS(SELECT FROM study_groups WHERE teacher_id=$1)
      OR EXISTS(SELECT FROM question_bank WHERE teacher_id=$1)
      OR EXISTS(SELECT FROM editor_drafts WHERE teacher_id=$1)
      OR EXISTS(SELECT FROM attempts WHERE student_id=$1)
      OR EXISTS(SELECT FROM group_students WHERE student_id=$1)
      OR EXISTS(SELECT FROM favorites WHERE student_id=$1)
      OR EXISTS(SELECT FROM test_runs WHERE student_id=$1)`,
      member.id,
    );
    check(
      !linked.length,
      "У пользователя есть учебные данные. Для другой роли создайте отдельный аккаунт.",
    );
  }
  await sql(
    `UPDATE users SET role=$2,disabled=$3,program_id=$4,
    session_version=session_version+1 WHERE id=$1`,
    member.id,
    f.role,
    !!f.disabled,
    f.program_id || null,
  );
}
module.exports = { adminState, adminAction };
