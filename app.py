import hmac
import os
import secrets
from functools import wraps
from datetime import timezone
from pathlib import Path

import click
import psycopg
from dotenv import load_dotenv
from flask import (
    Flask, abort, flash, redirect, render_template, request, session, url_for,
)
from psycopg.rows import dict_row
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.getenv("SECRET_KEY") or secrets.token_hex(32),
    MAX_CONTENT_LENGTH=64_000,
    SESSION_COOKIE_SAMESITE="Lax",
)


def connect():
    return psycopg.connect(
        os.getenv("DATABASE_URL", "dbname=testing_system"), row_factory=dict_row
    )


@app.cli.command("init-db")
@click.option("--demo", is_flag=True, help="Добавить демонстрационные аккаунты и тест.")
def init_db(demo):
    with connect() as db:
        db.execute((ROOT / "schema.sql").read_text(encoding="utf-8"))
        if demo:
            for username, password, role in (
                ("teacher", "Teacher-demo1", "teacher"),
                ("student", "Student-demo1", "student"),
            ):
                db.execute(
                    "INSERT INTO users (username, password_hash, role) VALUES (%s, %s, %s) "
                    "ON CONFLICT (username) DO NOTHING",
                    (username, generate_password_hash(password), role),
                )
            teacher = db.execute(
                "SELECT id, role FROM users WHERE username = 'teacher' FOR UPDATE"
            ).fetchone()
            if teacher["role"] != "teacher":
                raise click.ClickException("Логин teacher уже используется другим пользователем.")
            title = "Основы баз данных"
            exists = db.execute(
                "SELECT id FROM tests WHERE teacher_id = %s AND title = %s",
                (teacher["id"], title),
            ).fetchone()
            if not exists:
                test = db.execute(
                    "INSERT INTO tests (teacher_id, title, published) VALUES (%s, %s, TRUE) RETURNING id",
                    (teacher["id"], title),
                ).fetchone()
                demo_questions = [
                    ("Как получить данные из таблицы?", ["SELECT", "INSERT", "DELETE"], 0),
                    ("Как добавить строку?", ["DROP", "INSERT", "SELECT"], 1),
                    ("Что однозначно определяет строку?", ["Индекс", "Имя таблицы", "Первичный ключ"], 2),
                    ("Как отфильтровать строки?", ["WHERE", "ORDER BY", "GROUP BY"], 0),
                    ("Какая команда сортирует результат?", ["UPDATE", "ORDER BY", "DELETE"], 1),
                ]
                for prompt, options, correct in demo_questions:
                    add_question(db, test["id"], prompt, options, correct)
    click.echo("База подготовлена.")


@app.cli.command("add-user")
@click.argument("username")
@click.argument("role", type=click.Choice(["teacher", "student"]))
@click.password_option()
def add_user(username, role, password):
    if not 1 <= len(username.strip()) <= 80 or len(password) < 8:
        raise click.ClickException("Укажите логин до 80 символов и пароль от 8 символов.")
    with connect() as db:
        user = db.execute(
            "INSERT INTO users (username, password_hash, role) VALUES (%s, %s, %s) "
            "ON CONFLICT (username) DO NOTHING RETURNING id",
            (username.strip(), generate_password_hash(password), role),
        ).fetchone()
        if not user:
            raise click.ClickException("Этот логин уже занят.")
    click.echo("Пользователь добавлен.")


def add_question(db, test_id, prompt, options, correct):
    question = db.execute(
        "INSERT INTO questions (test_id, prompt) VALUES (%s, %s) RETURNING id",
        (test_id, prompt),
    ).fetchone()
    add_options(db, question["id"], options, correct)


def add_options(db, question_id, options, correct):
    for index, option in enumerate(options):
        db.execute(
            "INSERT INTO answer_options (question_id, label, correct) VALUES (%s, %s, %s)",
            (question_id, option, index == correct),
        )


def csrf_token():
    if "csrf" not in session:
        session["csrf"] = secrets.token_hex(24)
    return session["csrf"]


app.jinja_env.globals["csrf_token"] = csrf_token
app.jinja_env.globals["utc"] = timezone.utc


@app.before_request
def check_csrf():
    if request.method == "POST":
        expected = session.get("csrf")
        submitted = request.form.get("csrf", "")
        if not expected or not hmac.compare_digest(expected.encode(), submitted.encode()):
            abort(400, "Обновите страницу и повторите действие.")


def role_required(role):
    def decorate(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if "user_id" not in session:
                return redirect(url_for("login"))
            if session["role"] != role:
                abort(403)
            return view(*args, **kwargs)
        return wrapped
    return decorate


@app.get("/")
def index():
    return redirect(url_for({"teacher": "teacher", "student": "student"}.get(session.get("role"), "login")))


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        with connect() as db:
            user = db.execute(
                "SELECT * FROM users WHERE username = %s",
                (request.form.get("username", "").strip(),),
            ).fetchone()
        if user and check_password_hash(user["password_hash"], request.form.get("password", "")):
            session.clear()
            session.update(user_id=user["id"], role=user["role"], username=user["username"])
            return redirect(url_for("index"))
        flash("Неверный логин или пароль.")
    return render_template("page.html", page="login", title="Вход")


@app.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


@app.get("/account")
def account():
    user_id = session.get("user_id")
    role = session.get("role")
    if user_id is None:
        return redirect(url_for("login"))

    with connect() as db:
        if role == "student":
            activity = db.execute(
                """
                SELECT a.id, t.title, a.score, a.total, a.submitted_at
                FROM attempts a JOIN tests t ON t.id = a.test_id
                WHERE a.student_id = %s
                ORDER BY a.submitted_at DESC, a.id DESC
                """,
                (user_id,),
            ).fetchall()
            correct = sum(row["score"] for row in activity)
            total = sum(row["total"] for row in activity)
            summary = {
                "Пройдено тестов": len(activity),
                "Правильных ответов": f"{correct} из {total}" if total else "—",
                "Общий результат": f"{100 * correct / total:.1f}%".replace(".", ",") if total else "—",
            }
        else:
            activity = db.execute(
                """
                SELECT t.id, t.title, t.published, COUNT(a.id) AS attempt_count
                FROM tests t LEFT JOIN attempts a ON a.test_id = t.id
                WHERE t.teacher_id = %s
                GROUP BY t.id
                ORDER BY t.id DESC
                """,
                (user_id,),
            ).fetchall()
            summary = {
                "Мои тесты": len(activity),
                "Опубликовано": sum(row["published"] for row in activity),
                "Попыток студентов": sum(row["attempt_count"] for row in activity),
            }
    return render_template(
        "page.html", page="account", title="Личный кабинет", activity=activity, summary=summary
    )


@app.post("/account/password")
def change_password():
    user_id = session.get("user_id")
    if user_id is None:
        return redirect(url_for("login"))

    current = request.form.get("current_password", "")
    new = request.form.get("new_password", "")
    confirmation = request.form.get("confirm_password", "")
    if not 8 <= len(new) <= 128:
        flash("Новый пароль должен содержать от 8 до 128 символов.")
    elif new != confirmation:
        flash("Новый пароль и подтверждение не совпадают.")
    elif new == current:
        flash("Введите пароль, отличный от текущего.")
    else:
        with connect() as db:
            user = db.execute(
                "SELECT password_hash FROM users WHERE id = %s FOR UPDATE",
                (user_id,),
            ).fetchone()
            if user and check_password_hash(user["password_hash"], current):
                db.execute(
                    "UPDATE users SET password_hash = %s WHERE id = %s",
                    (generate_password_hash(new), user_id),
                )
                flash("Пароль изменён.")
            else:
                flash("Текущий пароль указан неверно.")
    return redirect(url_for("account") + "#password")


@app.route("/teacher", methods=["GET", "POST"])
@role_required("teacher")
def teacher():
    with connect() as db:
        if request.method == "POST":
            title = request.form.get("title", "").strip()
            if 1 <= len(title) <= 120:
                test = db.execute(
                    "INSERT INTO tests (teacher_id, title) VALUES (%s, %s) RETURNING id",
                    (session["user_id"], title),
                ).fetchone()
                return redirect(url_for("edit_test", test_id=test["id"]))
            flash("Введите название длиной до 120 символов.")
        tests = db.execute(
            "SELECT * FROM tests WHERE teacher_id = %s ORDER BY id DESC", (session["user_id"],)
        ).fetchall()
    return render_template("page.html", page="teacher", title="Мои тесты", tests=tests)


def owned_test(db, test_id):
    test = db.execute(
        "SELECT * FROM tests WHERE id = %s AND teacher_id = %s FOR UPDATE",
        (test_id, session["user_id"]),
    ).fetchone()
    if not test:
        abort(404)
    return test


def load_questions(db, test_id):
    questions = db.execute(
        "SELECT * FROM questions WHERE test_id = %s ORDER BY id", (test_id,)
    ).fetchall()
    for question in questions:
        question["options"] = db.execute(
            "SELECT * FROM answer_options WHERE question_id = %s ORDER BY id",
            (question["id"],),
        ).fetchall()
    return questions


@app.route("/teacher/tests/<int:test_id>", methods=["GET", "POST"])
@role_required("teacher")
def edit_test(test_id):
    with connect() as db:
        test = owned_test(db, test_id)
        if request.method == "POST":
            if test["published"]:
                abort(409, "Опубликованный тест закрыт для редактирования.")
            action = request.form.get("action")
            if action == "rename":
                title = request.form.get("title", "").strip()
                if 1 <= len(title) <= 120:
                    db.execute("UPDATE tests SET title = %s WHERE id = %s", (title, test_id))
                else:
                    flash("Введите название длиной до 120 символов.")
            elif action == "publish":
                if load_questions(db, test_id):
                    db.execute("UPDATE tests SET published = TRUE WHERE id = %s", (test_id,))
                    flash("Тест опубликован.")
                else:
                    flash("Добавьте хотя бы один вопрос.")
            elif action in {"add", "edit", "delete"}:
                question_id = request.form.get("question_id", type=int)
                if action != "add":
                    question = db.execute(
                        "SELECT id FROM questions WHERE id = %s AND test_id = %s",
                        (question_id, test_id),
                    ).fetchone()
                    if not question:
                        abort(404)
                if action == "delete":
                    db.execute("DELETE FROM questions WHERE id = %s", (question_id,))
                else:
                    prompt = request.form.get("prompt", "").strip()
                    options = [value.strip() for value in request.form.getlist("option")]
                    correct = request.form.get("correct", type=int)
                    if not (1 <= len(prompt) <= 400 and len(options) == 3
                            and all(1 <= len(option) <= 160 for option in options)
                            and len({option.casefold() for option in options}) == 3
                            and correct in range(3)):
                        flash("Введите вопрос, три разных варианта и выберите правильный.")
                    elif action == "add":
                        add_question(db, test_id, prompt, options, correct)
                    else:
                        db.execute("UPDATE questions SET prompt = %s WHERE id = %s", (prompt, question_id))
                        db.execute("DELETE FROM answer_options WHERE question_id = %s", (question_id,))
                        add_options(db, question_id, options, correct)
            else:
                abort(400)
            return redirect(url_for("edit_test", test_id=test_id))
        questions = load_questions(db, test_id)
    return render_template("page.html", page="edit", title=test["title"], test=test, questions=questions)


@app.get("/teacher/tests/<int:test_id>/results")
@role_required("teacher")
def results(test_id):
    with connect() as db:
        test = owned_test(db, test_id)
        attempts = db.execute(
            "SELECT a.*, u.username FROM attempts a JOIN users u ON a.student_id = u.id "
            "WHERE a.test_id = %s ORDER BY a.submitted_at DESC", (test_id,)
        ).fetchall()
    return render_template("page.html", page="results", title=test["title"], attempts=attempts, test=test)


@app.get("/student")
@role_required("student")
def student():
    with connect() as db:
        tests = db.execute(
            "SELECT t.*, a.id AS attempt_id, a.score, a.total FROM tests t "
            "LEFT JOIN attempts a ON a.test_id = t.id AND a.student_id = %s "
            "WHERE t.published ORDER BY t.id DESC", (session["user_id"],)
        ).fetchall()
    completed = [test for test in tests if test["attempt_id"] is not None]
    correct = sum(test["score"] for test in completed)
    total = sum(test["total"] for test in completed)
    return render_template(
        "page.html", page="student", title="Мои тесты", tests=tests,
        completed_count=len(completed), correct=correct, total=total,
        accuracy=round(100 * correct / total, 1) if total else None,
    )


@app.route("/student/tests/<int:test_id>", methods=["GET", "POST"])
@role_required("student")
def take_test(test_id):
    student_id = session["user_id"]
    with connect() as db:
        test = db.execute("SELECT * FROM tests WHERE id = %s AND published", (test_id,)).fetchone()
        if not test:
            abort(404)
        attempt = db.execute(
            "SELECT id FROM attempts WHERE student_id = %s AND test_id = %s",
            (student_id, test_id),
        ).fetchone()
        if attempt:
            return redirect(url_for("result", attempt_id=attempt["id"]))
        questions = load_questions(db, test_id)
        if request.method == "POST":
            answers = []
            score = 0
            for question in questions:
                raw = request.form.get(f"q{question['id']}")
                option = next((o for o in question["options"] if str(o["id"]) == raw), None)
                if raw is not None and option is None:
                    abort(400, "Вариант ответа не относится к вопросу.")
                answers.append((question["id"], option["id"] if option else None))
                score += int(option is not None and option["correct"])
            attempt = db.execute(
                "INSERT INTO attempts (student_id, test_id, score, total) VALUES (%s, %s, %s, %s) "
                "ON CONFLICT (student_id, test_id) DO NOTHING RETURNING id",
                (student_id, test_id, score, len(questions)),
            ).fetchone()
            if not attempt:
                return redirect(url_for("take_test", test_id=test_id))
            for question_id, option_id in answers:
                db.execute(
                    "INSERT INTO student_answers VALUES (%s, %s, %s, %s)",
                    (attempt["id"], test_id, question_id, option_id),
                )
            return redirect(url_for("result", attempt_id=attempt["id"]))
    return render_template("page.html", page="take", title=test["title"], questions=questions)


@app.get("/student/attempts/<int:attempt_id>")
@role_required("student")
def result(attempt_id):
    with connect() as db:
        attempt = db.execute(
            "SELECT a.*, t.title FROM attempts a JOIN tests t ON a.test_id = t.id "
            "WHERE a.id = %s AND a.student_id = %s", (attempt_id, session["user_id"])
        ).fetchone()
        if not attempt:
            abort(404)
        review = db.execute(
            """
            SELECT q.prompt, selected.label AS selected_label,
                   expected.label AS correct_label, selected.correct AS is_correct
            FROM student_answers a
            JOIN questions q ON q.id = a.question_id
            LEFT JOIN answer_options selected ON selected.id = a.option_id
            JOIN answer_options expected ON expected.question_id = q.id AND expected.correct
            WHERE a.attempt_id = %s
            ORDER BY q.id
            """,
            (attempt_id,),
        ).fetchall()
    return render_template(
        "page.html", page="result", title=attempt["title"], attempt=attempt,
        accuracy=round(100 * attempt["score"] / attempt["total"], 1), review=review,
    )


if __name__ == "__main__":
    app.run(port=5001)
