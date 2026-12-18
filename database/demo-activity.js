// Only for an empty database initialized with --demo.
const { randomBytes } = require("node:crypto");
const { hash } = require("./db");
const { copyQuestions } = require("./questions");
module.exports = async function demoActivity(sql) {
  const [teacher] = await sql("SELECT id FROM users WHERE username='teacher'");
  const [student] = await sql("SELECT id FROM users WHERE username='student'");
  const tests = await sql(
    "SELECT id FROM tests WHERE teacher_id=$1 ORDER BY id",
    teacher.id,
  );
  const names = [
    "Анна Соколова",
    "Марк Орлов",
    "Полина Белова",
    "Ян Власов",
    "Ева Романова",
    "Олег Исаев",
    "София Морозова",
    "Роман Попов",
    "Лев Петров",
    "Елена Грачева",
    "Мария Котова",
  ];
  const secret = await hash(randomBytes(32).toString("hex"));
  const [faculty] = await sql(
    "INSERT INTO faculties(name) VALUES('Информационные технологии') RETURNING id",
  );
  const [program] = await sql(
    "INSERT INTO programs(faculty_id,name) VALUES($1,'Информационные системы') RETURNING id",
    faculty.id,
  );
  await sql("UPDATE users SET program_id=$1 WHERE role='student'", program.id);
  await sql(
    "UPDATE tests SET folder='Информатика / 1 семестр',published_at=now()-interval '65 days' WHERE teacher_id=$1",
    teacher.id,
  );
  for (const [groupIndex, name] of ["ИС-21", "ИС-22"].entries()) {
    const [group] = await sql(
      "INSERT INTO study_groups(teacher_id,name) VALUES($1,$2) RETURNING id",
      teacher.id,
      name,
    );
    const [assignment] = await sql(
      `INSERT INTO tests(teacher_id,title,topic,folder,group_id,published,due_at,published_at)
      VALUES($1,'Контрольная · SQL','Базы данных','Информатика / 1 семестр',$2,true,now()-interval '2 days',now()-interval '35 days') RETURNING id`,
      teacher.id,
      group.id,
    );
    await sql("INSERT INTO test_groups VALUES($1,$2)", assignment.id, group.id);
    await copyQuestions(sql, teacher.id, assignment.id, tests[0].id, null);
    for (let i = 0; i < 6; i++) {
      const n = groupIndex * 6 + i;
      const member =
        n === 0
          ? student
          : (
              await sql(
                "INSERT INTO users(username,password_hash,role,program_id) VALUES($1,$2,'student',$3) RETURNING id",
                names[n - 1],
                secret,
                program.id,
              )
            )[0];
      await sql(
        "INSERT INTO group_students VALUES($1,$2)",
        group.id,
        member.id,
      );
      for (const [j, test] of [
        tests[3],
        tests[4],
        tests[5],
        assignment,
      ].entries()) {
        if (i === 5 && j === 3) continue;
        const days = [42, 26, 15, 8][j] - (i + groupIndex);
        const score =
          n === 0
            ? [3, 4, 5, 4][j]
            : Math.min(5, 2 + ((n + j) % 3) + Math.floor(j / 2) + groupIndex);
        const [attempt] = await sql(
          `INSERT INTO attempts(student_id,test_id,score,total,submitted_at)
          VALUES($1,$2,$3,5,now()-$4*interval '1 day') RETURNING id`,
          member.id,
          test.id,
          score,
          days,
        );
        await sql(
          `INSERT INTO student_answers(attempt_id,test_id,question_id,option_id)
          SELECT $1,$2,q.id,(SELECT o.id FROM answer_options o WHERE o.question_id=q.id AND o.correct=(q.pos<=$3) ORDER BY o.id LIMIT 1)
          FROM (SELECT id,row_number() OVER (ORDER BY id) pos FROM questions WHERE test_id=$2) q`,
          attempt.id,
          test.id,
          score,
        );
      }
    }
  }
  for (const [i, t] of tests.slice(0, 3).entries())
    await sql(
      "UPDATE tests SET due_at=date_trunc('day',now())+interval '1 day' -interval '1 second'+$2*interval '1 day' WHERE id=$1",
      t.id,
      i * 3,
    );
};
