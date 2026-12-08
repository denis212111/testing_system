import hmac
import os
import secrets
from collections import Counter
from functools import wraps
from datetime import datetime, timedelta, timezone
from io import BytesIO
from math import ceil
from pathlib import Path
from zoneinfo import ZoneInfo

import click
import psycopg
from dotenv import load_dotenv
from flask import (
    Flask, abort, flash, redirect, render_template, request, send_file, session, url_for,
)
from PIL import Image, ImageOps
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.security import check_password_hash, generate_password_hash
from demo_data import DEMO_TESTS, DEMO_TOPICS
from spreadsheet import results_workbook

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
TEST_TIMEZONE = ZoneInfo(os.getenv("TEST_TIMEZONE", "Asia/Irkutsk"))
AUTH_WINDOW = timedelta(minutes=15)
SESSION_LIFETIME = timedelta(hours=8)
AVATAR_MAX_BYTES = 2 * 1024 * 1024
AVATAR_MAX_PIXELS = 24_000_000
PROFILE_LIMITS = {"full_name": 100, "institution": 120, "about": 500}
UNKNOWN_PASSWORD_HASH = generate_password_hash(secrets.token_hex(32))

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.getenv("SECRET_KEY") or secrets.token_hex(32),
    MAX_CONTENT_LENGTH=64_000,
    PERMANENT_SESSION_LIFETIME=SESSION_LIFETIME,
    SESSION_REFRESH_EACH_REQUEST=False,
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("SESSION_COOKIE_SECURE") == "1",
)


def connect():
    return psycopg.connect(
        os.getenv("DATABASE_URL", "dbname=testing_system"), row_factory=dict_row
    )


@app.cli.command("init-db")
@click.option("--demo", is_flag=True, help="Добавить демонстрационные аккаунты и шесть тестов.")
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
            for title, questions in DEMO_TESTS.items():
                exists = db.execute(
                    "SELECT id FROM tests WHERE teacher_id = %s AND title = %s ORDER BY id LIMIT 1",
                    (teacher["id"], title),
                ).fetchone()
                if exists:
                    db.execute(
                        "UPDATE tests SET topic = %s WHERE id = %s AND topic IS NULL",
                        (DEMO_TOPICS[title], exists["id"]),
                    )
                    continue
                test = db.execute(
                    "INSERT INTO tests (teacher_id, title, topic, published) VALUES (%s, %s, %s, TRUE) RETURNING id",
                    (teacher["id"], title, DEMO_TOPICS[title]),
                ).fetchone()
                for prompt, options, correct in questions:
                    add_question(db, test["id"], prompt, options, correct)
    click.echo("База подготовлена.")


@app.cli.command("add-user")
@click.argument("username")
@click.argument("role", type=click.Choice(["teacher", "student"]))
@click.password_option()
def add_user(username, role, password):
    username = username.strip()
    if not 1 <= len(username) <= 80 or len(password) < 8:
        raise click.ClickException("Укажите логин до 80 символов и пароль от 8 символов.")
    if not create_user(username, password, role):
        raise click.ClickException("Этот логин уже занят.")
    click.echo("Пользователь добавлен.")


def create_user(username, password, role):
    password_hash = generate_password_hash(password)
    with connect() as db:
        return db.execute(
            "INSERT INTO users (username, password_hash, role) VALUES (%s, %s, %s) "
            "ON CONFLICT (username) DO NOTHING RETURNING id, username, role, session_version",
            (username, password_hash, role),
        ).fetchone()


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
app.jinja_env.globals["test_timezone"] = TEST_TIMEZONE


@app.before_request
def check_session_and_csrf():
    if request.endpoint == "static":
        return
    if "user_id" in session:
        version = session.get("session_version")
        expires_at = session.get("expires_at", 0)
        user = None
        if version is not None and expires_at > datetime.now(timezone.utc).timestamp():
            with connect() as db:
                user = db.execute(
                    "SELECT role, session_version FROM users WHERE id = %s",
                    (session["user_id"],),
                ).fetchone()
        if not user or user["session_version"] != version or user["role"] != session.get("role"):
            session.clear()
    if request.method == "POST":
        if request.endpoint == "account_profile":
            request.max_content_length = AVATAR_MAX_BYTES + 32 * 1024
        expected = session.get("csrf")
        submitted = request.form.get("csrf", "")
        if not expected or not hmac.compare_digest(expected.encode(), submitted.encode()):
            if request.endpoint == "take_test" and request.form.get("action") == "save":
                return {"error": "csrf"}, 400
            return_to = url_for("index")
            return_label = "Войти"
            if request.endpoint in {"login", "register"}:
                return_to = url_for(request.endpoint)
                return_label = "Открыть форму заново"
            elif session.get("user_id"):
                return_label = "К списку тестов"
                if request.endpoint == "change_password":
                    return_to = url_for("account_profile", _anchor="password")
                    return_label = "К смене пароля"
                elif request.url_rule and "GET" in request.url_rule.methods:
                    return_to = url_for(request.endpoint, **request.view_args)
                    return_label = "Открыть страницу заново"
            return render_template(
                "page.html", page="stale_form", title="Форма устарела",
                return_to=return_to, return_label=return_label,
            ), 400


@app.errorhandler(RequestEntityTooLarge)
def request_too_large(error):
    if request.endpoint == "account_profile" and session.get("user_id"):
        flash("Фотография должна быть не больше 2 МБ.")
        return redirect(url_for("account_profile"), code=303)
    return error


@app.after_request
def secure_response(response):
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; "
        "form-action 'self'; object-src 'none'"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    if request.endpoint != "static":
        response.headers["Cache-Control"] = "no-store"
    if app.config["SESSION_COOKIE_SECURE"]:
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    return response


def auth_wait(*limits):
    now = datetime.now(timezone.utc)
    with connect() as db:
        db.execute("DELETE FROM auth_limits WHERE expires_at < %s", (now - AUTH_WINDOW,))
        for scope, subject, maximum in limits:
            accepted = db.execute(
                """
                INSERT INTO auth_limits (scope, subject, attempts, expires_at) VALUES (%s, %s, 1, %s)
                ON CONFLICT (scope, subject) DO UPDATE SET
                    attempts = CASE WHEN auth_limits.expires_at <= %s THEN 1 ELSE auth_limits.attempts + 1 END,
                    expires_at = CASE WHEN auth_limits.expires_at <= %s THEN EXCLUDED.expires_at ELSE auth_limits.expires_at END
                WHERE auth_limits.expires_at <= %s OR auth_limits.attempts < %s
                RETURNING expires_at
                """, (scope, subject, now + AUTH_WINDOW, now, now, now, maximum),
            ).fetchone()
            if not accepted:
                bucket = db.execute(
                    "SELECT expires_at FROM auth_limits WHERE scope = %s AND subject = %s", (scope, subject),
                ).fetchone()
                return max(1, ceil((bucket["expires_at"] - now).total_seconds())) if bucket else 1
    return 0


def too_many_attempts(wait, *, return_to=None, return_label="На главную"):
    minutes = ceil(wait / 60)
    return (
        render_template(
            "page.html", page="limited", title="Слишком много попыток", wait_minutes=minutes,
            return_to=return_to, return_label=return_label,
        ),
        429,
        {"Retry-After": str(wait)},
    )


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


def sign_in(user):
    session.clear()
    session.permanent = True
    session.update(
        user_id=user["id"], role=user["role"], username=user["username"],
        session_version=user["session_version"],
        expires_at=(datetime.now(timezone.utc) + SESSION_LIFETIME).timestamp(),
    )
    return redirect(url_for("index"))


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        username = request.form.get("username", "").strip()
        limits = [("login_ip", request.remote_addr or "", 40)]
        if 1 <= len(username) <= 80 and "\x00" not in username:
            limits.append(("login_user", username, 8))
        wait = auth_wait(*limits)
        if wait:
            return too_many_attempts(wait)

        user = None
        with connect() as db:
            if len(limits) == 2:
                user = db.execute(
                    "SELECT id, username, role, password_hash, session_version FROM users WHERE username = %s",
                    (username,),
                ).fetchone()
            stored_hash = user["password_hash"] if user else UNKNOWN_PASSWORD_HASH
            matches = check_password_hash(stored_hash, request.form.get("password", ""))
            if user and matches:
                db.execute(
                    "DELETE FROM auth_limits WHERE scope = 'login_user' AND subject = %s", (username,),
                )
                return sign_in(user)
        flash("Неверный логин или пароль.")
    return render_template("page.html", page="login", title="Вход")


@app.route("/register", methods=["GET", "POST"])
def register():
    if "user_id" in session:
        return redirect(url_for("index"))

    username = ""
    if request.method == "POST":
        wait = auth_wait(("register_ip", request.remote_addr or "", 10))
        if wait:
            return too_many_attempts(wait)
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        confirmation = request.form.get("confirm_password", "")

        if not 1 <= len(username) <= 80 or not username.isprintable():
            flash("Введите логин от 1 до 80 символов без переносов строк и знаков табуляции.")
        elif not 8 <= len(password) <= 128:
            flash("Пароль должен содержать от 8 до 128 символов.")
        elif password != confirmation:
            flash("Пароли не совпадают.")
        else:
            user = create_user(username, password, "student")
            if user:
                return sign_in(user)
            flash("Этот логин уже занят. Выберите другой или войдите в свой аккаунт.")

    return render_template("page.html", page="register", title="Регистрация студента", username=username[:80])


@app.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


def prepare_avatar(upload):
    raw = upload.stream.read(AVATAR_MAX_BYTES + 1)
    if len(raw) > AVATAR_MAX_BYTES:
        raise ValueError("Фотография должна быть не больше 2 МБ.")
    try:
        with Image.open(BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width * image.height > AVATAR_MAX_PIXELS:
                raise ValueError("Выберите фотографию разрешением до 24 мегапикселей.")
            if getattr(image, "is_animated", False):
                raise ValueError("Выберите фотографию без анимации.")
            image = ImageOps.exif_transpose(image)
            image.thumbnail((512, 512), Image.Resampling.LANCZOS)
            output = BytesIO()
            image.convert("RGB").save(output, "JPEG", quality=86)
            return output.getvalue()
    except (OSError, SyntaxError, Image.DecompressionBombError) as error:
        raise ValueError("Загрузите фотографию в формате JPG, PNG или WebP.") from error


def save_profile(user_id, values):
    if any(len(values[key]) > limit for key, limit in PROFILE_LIMITS.items()):
        raise ValueError("Проверьте длину полей в профиле.")
    if not all(not value or value.isprintable() for value in (values["full_name"], values["institution"])):
        raise ValueError("Имя и учебное заведение нужно указать в одну строку.")
    if any(not char.isprintable() and char not in "\r\n\t" for char in values["about"]):
        raise ValueError("Поле «О себе» должно содержать обычный текст.")

    upload = request.files.get("avatar")
    remove_avatar = request.form.get("remove_avatar") == "1"
    if upload and remove_avatar:
        raise ValueError("Выберите одно действие: загрузить новую фотографию или удалить текущую.")
    avatar = prepare_avatar(upload) if upload else None
    with connect() as db:
        db.execute(
            """
            INSERT INTO profiles (user_id, full_name, institution, about, avatar)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (user_id) DO UPDATE SET
                full_name = EXCLUDED.full_name,
                institution = EXCLUDED.institution,
                about = EXCLUDED.about,
                avatar = CASE WHEN %s THEN NULL ELSE COALESCE(EXCLUDED.avatar, profiles.avatar) END
            """,
            (user_id, values["full_name"], values["institution"], values["about"], avatar, remove_avatar),
        )


@app.get("/account/avatar")
def account_avatar():
    user_id = session.get("user_id")
    if user_id is None:
        abort(404)
    with connect() as db:
        profile = db.execute("SELECT avatar FROM profiles WHERE user_id = %s", (user_id,)).fetchone()
    if not profile or profile["avatar"] is None:
        abort(404)
    return send_file(BytesIO(profile["avatar"]), mimetype="image/jpeg")


def load_profile(db, user_id):
    return db.execute(
        "SELECT full_name, institution, about, avatar IS NOT NULL AS has_avatar "
        "FROM profiles WHERE user_id = %s",
        (user_id,),
    ).fetchone()


@app.route("/account/profile", methods=["GET", "POST"])
def account_profile():
    user_id = session.get("user_id")
    if user_id is None:
        return redirect(url_for("login"))

    submitted = None
    if request.method == "POST":
        submitted = {key: request.form.get(key, "").strip() for key in PROFILE_LIMITS}
        try:
            save_profile(user_id, submitted)
        except ValueError as error:
            flash(str(error))
        else:
            flash("Профиль сохранён.")
            return redirect(url_for("account"), code=303)

    with connect() as db:
        profile = load_profile(db, user_id)
    fields = profile or dict.fromkeys(PROFILE_LIMITS, "")
    if submitted is not None:
        fields = {key: submitted[key][:limit] for key, limit in PROFILE_LIMITS.items()}
    return render_template(
        "page.html", page="profile", title="Редактирование профиля",
        profile=profile, profile_fields=fields,
    ), 400 if submitted is not None else 200


@app.get("/account")
def account():
    user_id = session.get("user_id")
    role = session.get("role")
    if user_id is None:
        return redirect(url_for("login"))

    activity_days = []
    activity_today = None
    with connect() as db:
        profile = load_profile(db, user_id)
        if role == "student":
            finish_expired_runs(db, student_id=user_id)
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
            activity_today = datetime.now(TEST_TIMEZONE).date()
            first_day = activity_today - timedelta(days=activity_today.weekday() + 21)
            attempts_by_day = Counter(row["submitted_at"].astimezone(TEST_TIMEZONE).date() for row in activity)
            days = (first_day + timedelta(days=offset) for offset in range(28))
            activity_days = [(day, attempts_by_day[day]) for day in days]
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
        "page.html", page="account", title="Личный кабинет", activity=activity, summary=summary,
        profile=profile, activity_days=activity_days, activity_today=activity_today,
    )


@app.route("/teacher/groups", methods=["GET", "POST"])
@role_required("teacher")
def groups():
    teacher_id = session["user_id"]
    with connect() as db:
        if request.method == "POST":
            if request.form.get("action") == "create":
                name = request.form.get("name", "").strip()
                if 1 <= len(name) <= 80:
                    group = db.execute(
                        "INSERT INTO study_groups (teacher_id, name) VALUES (%s, %s) "
                        "ON CONFLICT DO NOTHING RETURNING id", (teacher_id, name),
                    ).fetchone()
                    flash("Группа создана." if group else "Группа с таким названием уже есть.")
                else:
                    flash("Введите название группы длиной до 80 символов.")
            elif request.form.get("action") == "members":
                group_id = request.form.get("group_id", type=int)
                group = db.execute(
                    "SELECT id FROM study_groups WHERE id = %s AND teacher_id = %s FOR UPDATE",
                    (group_id, teacher_id),
                ).fetchone()
                if not group:
                    abort(404)
                selected = request.form.getlist("student_id", type=int)
                db.execute("DELETE FROM group_students WHERE group_id = %s", (group_id,))
                db.execute(
                    "INSERT INTO group_students (group_id, student_id) "
                    "SELECT %s, id FROM users WHERE role = 'student' AND id = ANY(%s)",
                    (group_id, selected),
                )
                flash("Состав группы сохранён.")
            else:
                abort(400)
            return redirect(url_for("groups"))
        study_groups = db.execute(
            """
            SELECT g.id, g.name, ARRAY(SELECT student_id FROM group_students WHERE group_id = g.id) AS members
            FROM study_groups g WHERE g.teacher_id = %s ORDER BY g.name
            """, (teacher_id,),
        ).fetchall()
        students = db.execute("SELECT id, username FROM users WHERE role = 'student' ORDER BY username").fetchall()
    return render_template("page.html", page="groups", title="Учебные группы", groups=study_groups, students=students)


@app.post("/account/password")
def change_password():
    user_id = session.get("user_id")
    if user_id is None:
        return redirect(url_for("login"))
    password_url = url_for("account_profile", _anchor="password")
    wait = auth_wait(("password_user", str(user_id), 8))
    if wait:
        return too_many_attempts(wait, return_to=password_url, return_label="К смене пароля")

    current = request.form.get("current_password", "")
    new = request.form.get("new_password", "")
    confirmation = request.form.get("confirm_password", "")
    if not 8 <= len(new) <= 128:
        flash("Новый пароль должен содержать от 8 до 128 символов.", "password")
    elif new != confirmation:
        flash("Новый пароль и подтверждение не совпадают.", "password")
    elif new == current:
        flash("Введите пароль, отличный от текущего.", "password")
    else:
        with connect() as db:
            user = db.execute(
                "SELECT password_hash FROM users WHERE id = %s AND session_version = %s FOR UPDATE",
                (user_id, session["session_version"]),
            ).fetchone()
            if user and check_password_hash(user["password_hash"], current):
                updated = db.execute(
                    "UPDATE users SET password_hash = %s, session_version = session_version + 1 "
                    "WHERE id = %s RETURNING session_version",
                    (generate_password_hash(new), user_id),
                ).fetchone()
            else:
                flash("Текущий пароль указан неверно.", "password")
                return redirect(password_url, code=303)
        session["session_version"] = updated["session_version"]
        session.pop("csrf", None)
        flash("Пароль изменён. Остальные сеансы завершены.", "password")
    return redirect(password_url, code=303)


def filter_test_topics(tests):
    topics = {}
    for test in tests:
        if test["topic"]:
            topics.setdefault(test["topic"].casefold(), test["topic"])
    topic_key = request.args.get("topic", "").strip().casefold()
    selected = topics.get(topic_key, "")
    if selected:
        tests = [test for test in tests if (test["topic"] or "").casefold() == topic_key]
    return tests, sorted(topics.values(), key=str.casefold), selected


@app.route("/teacher", methods=["GET", "POST"])
@role_required("teacher")
def teacher():
    with connect() as db:
        if request.method == "POST":
            title = request.form.get("title", "").strip()
            topic = request.form.get("topic", "").strip()
            if not 1 <= len(title) <= 120 or not title.isprintable():
                flash("Введите название длиной до 120 символов в одну строку.")
            elif len(topic) > 60 or (topic and not topic.isprintable()):
                flash("Введите тему длиной до 60 символов в одну строку.")
            else:
                test = db.execute(
                    "INSERT INTO tests (teacher_id, title, topic) VALUES (%s, %s, %s) RETURNING id",
                    (session["user_id"], title, topic),
                ).fetchone()
                return redirect(url_for("edit_test", test_id=test["id"]))
        tests = db.execute(
            "SELECT * FROM tests WHERE teacher_id = %s ORDER BY id DESC", (session["user_id"],)
        ).fetchall()
    tests, topics, selected_topic = filter_test_topics(tests)
    return render_template(
        "page.html", page="teacher", title="Мои тесты", tests=tests,
        topics=topics, selected_topic=selected_topic,
    )


def owned_test(db, test_id):
    test = db.execute(
        "SELECT * FROM tests WHERE id = %s AND teacher_id = %s FOR NO KEY UPDATE",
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


def save_test_settings(db, test_id):
    duration = request.form.get("duration_minutes", "").strip()
    due = request.form.get("due_at", "").strip()
    group = request.form.get("group_id", "").strip()
    try:
        minutes = int(duration) if duration else None
        due_at = datetime.strptime(due, "%Y-%m-%dT%H:%M").replace(tzinfo=TEST_TIMEZONE) if due else None
        group_id = int(group) if group else None
        if minutes is not None and not 1 <= minutes <= 180:
            raise ValueError
        if group_id is not None and not 1 <= group_id <= 2_147_483_647:
            raise ValueError
    except ValueError:
        flash("Проверьте срок сдачи, группу и лимит времени от 1 до 180 минут.")
        return
    if group_id is not None and not db.execute(
        "SELECT id FROM study_groups WHERE id = %s AND teacher_id = %s", (group_id, session["user_id"]),
    ).fetchone():
        abort(404)
    if due_at and due_at <= datetime.now(timezone.utc):
        flash("Укажите будущий срок сдачи.")
        return
    db.execute(
        "UPDATE tests SET duration_minutes = %s, due_at = %s, group_id = %s WHERE id = %s",
        (minutes, due_at, group_id, test_id),
    )
    flash("Условия прохождения сохранены.")


@app.route("/teacher/tests/<int:test_id>", methods=["GET", "POST"])
@role_required("teacher")
def edit_test(test_id):
    with connect() as db:
        test = owned_test(db, test_id)
        if request.method == "POST":
            action = request.form.get("action")
            if action == "topic":
                topic = request.form.get("topic", "").strip()
                if len(topic) > 60 or (topic and not topic.isprintable()):
                    flash("Введите тему длиной до 60 символов в одну строку.")
                else:
                    db.execute("UPDATE tests SET topic = %s WHERE id = %s", (topic, test_id))
                    flash("Тема сохранена.")
                return redirect(url_for("edit_test", test_id=test_id))
            if test["published"]:
                abort(409, "Опубликованный тест закрыт для редактирования.")
            if action == "rename":
                title = request.form.get("title", "").strip()
                if 1 <= len(title) <= 120:
                    db.execute("UPDATE tests SET title = %s WHERE id = %s", (title, test_id))
                else:
                    flash("Введите название длиной до 120 символов.")
            elif action == "settings":
                save_test_settings(db, test_id)
            elif action == "publish":
                if test["due_at"] and test["due_at"] <= datetime.now(timezone.utc):
                    flash("Срок сдачи уже прошёл. Измените его перед публикацией.")
                elif load_questions(db, test_id):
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
        study_groups = db.execute(
            "SELECT id, name FROM study_groups WHERE teacher_id = %s ORDER BY name",
            (session["user_id"],),
        ).fetchall()
    return render_template(
        "page.html", page="edit", title=test["title"], test=test, questions=questions, groups=study_groups,
    )


@app.get("/teacher/reports")
@role_required("teacher")
def reports():
    teacher_id = session["user_id"]
    group_filter = request.args.get("group", "")
    with connect() as db:
        groups = db.execute(
            "SELECT id, name FROM study_groups WHERE teacher_id = %s ORDER BY name",
            (teacher_id,),
        ).fetchall()
        group_id = None
        if group_filter not in ("", "ungrouped"):
            group_id = next((group["id"] for group in groups if str(group["id"]) == group_filter), None)
            if group_id is None:
                abort(404)

        tests = db.execute(
            """
            SELECT t.id, t.title, t.topic, g.name AS group_name
            FROM tests t
            LEFT JOIN study_groups g ON g.id = t.group_id AND g.teacher_id = t.teacher_id
            WHERE t.teacher_id = %s AND t.published
              AND (%s OR t.group_id IS NOT DISTINCT FROM %s)
            ORDER BY t.id DESC
            """, (teacher_id, not group_filter, group_id),
        ).fetchall()
        test_ids = [test["id"] for test in tests]
        stats = {}
        if test_ids:
            finish_expired_runs(db, test_ids=test_ids)
            stats = {
                row["test_id"]: row for row in db.execute(
                    """
                    SELECT test_id, COUNT(*) AS submitted,
                           ROUND(AVG(100.0 * score / total), 1) AS average_result
                    FROM attempts
                    WHERE test_id = ANY(%s)
                    GROUP BY test_id
                    """, (test_ids,),
                )
            }
    return render_template(
        "page.html", page="reports", title="Ведомости",
        tests=tests, groups=groups, group_filter=group_filter, stats=stats,
    )


@app.get("/teacher/tests/<int:test_id>/results")
@role_required("teacher")
def results(test_id):
    with connect() as db:
        test = owned_test(db, test_id)
        finish_expired_runs(db, test_ids=[test_id])
        attempts = db.execute(
            "SELECT a.*, u.username FROM attempts a JOIN users u ON a.student_id = u.id "
            "WHERE a.test_id = %s ORDER BY a.submitted_at DESC", (test_id,)
        ).fetchall()
        question_stats = db.execute(
            """
            SELECT q.prompt, COUNT(a.attempt_id) AS recorded,
                   COUNT(*) FILTER (WHERE o.correct) AS correct,
                   COUNT(*) FILTER (WHERE NOT o.correct) AS wrong,
                   COUNT(a.attempt_id) FILTER (WHERE a.option_id IS NULL) AS skipped
            FROM questions q
            LEFT JOIN student_answers a ON a.question_id = q.id
            LEFT JOIN answer_options o ON o.id = a.option_id
            WHERE q.test_id = %s
            GROUP BY q.id
            ORDER BY q.id
            """, (test_id,),
        ).fetchall()
    if request.args.get("format") == "xlsx":
        return send_file(
            results_workbook(attempts, question_stats, TEST_TIMEZONE),
            download_name=f"results-{test_id}.xlsx", as_attachment=True,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    return render_template(
        "page.html", page="results", title=test["title"], attempts=attempts, test=test,
        question_stats=question_stats,
    )


@app.get("/student")
@role_required("student")
def student():
    student_id = session["user_id"]
    with connect() as db:
        finish_expired_runs(db, student_id=student_id)
        tests = db.execute(
            """
            SELECT t.*, g.name AS group_name, a.id AS attempt_id, a.score, a.total,
                   r.student_id IS NOT NULL AS started
            FROM tests t
            LEFT JOIN attempts a ON a.test_id = t.id AND a.student_id = %(student)s
            LEFT JOIN test_runs r ON r.test_id = t.id AND r.student_id = %(student)s
            LEFT JOIN study_groups g ON g.id = t.group_id
            LEFT JOIN group_students m ON m.group_id = t.group_id AND m.student_id = %(student)s
            WHERE t.published AND (t.group_id IS NULL OR m.student_id IS NOT NULL
                                   OR a.id IS NOT NULL OR r.student_id IS NOT NULL)
            ORDER BY t.id DESC
            """, {"student": student_id},
        ).fetchall()
    completed = [test for test in tests if test["attempt_id"] is not None]
    now = datetime.now(timezone.utc)
    for test in tests:
        test["closed"] = bool(test["due_at"] and test["due_at"] <= now)
    available = sum(not test["attempt_id"] and not test["closed"] for test in tests)
    correct = sum(test["score"] for test in completed)
    total = sum(test["total"] for test in completed)
    tests, topics, selected_topic = filter_test_topics(tests)
    return render_template(
        "page.html", page="student", title="Мои тесты", tests=tests,
        topics=topics, selected_topic=selected_topic,
        completed_count=len(completed), available=available, correct=correct, total=total,
        accuracy=round(100 * correct / total, 1) if total else None,
    )


def finish_run(db, run, questions, selections, submitted_at):
    answers = []
    score = 0
    for question in questions:
        selected = selections.get(str(question["id"]))
        option = next((o for o in question["options"] if o["id"] == selected), None)
        answers.append((question["id"], option["id"] if option else None))
        score += int(option is not None and option["correct"])
    attempt = db.execute(
        """
        INSERT INTO attempts (student_id, test_id, score, total, submitted_at)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (student_id, test_id) DO NOTHING RETURNING id
        """,
        (run["student_id"], run["test_id"], score, len(questions), submitted_at),
    ).fetchone()
    if not attempt:
        return find_attempt(db, run["student_id"], run["test_id"])["id"]

    with db.cursor() as cursor:
        cursor.executemany(
            "INSERT INTO student_answers VALUES (%s, %s, %s, %s)",
            [(attempt["id"], run["test_id"], question_id, option_id)
             for question_id, option_id in answers],
        )
    db.execute(
        "UPDATE test_runs SET answers = '{}', expires_at = NULL WHERE student_id = %s AND test_id = %s",
        (run["student_id"], run["test_id"]),
    )
    return attempt["id"]


def find_attempt(db, student_id, test_id):
    return db.execute(
        "SELECT id FROM attempts WHERE student_id = %s AND test_id = %s",
        (student_id, test_id),
    ).fetchone()


def finish_expired_runs(db, *, student_id=None, test_ids=None):
    expired = db.execute(
        """
        SELECT * FROM test_runs
        WHERE expires_at <= CURRENT_TIMESTAMP
          AND student_id = COALESCE(%(student_id)s::integer, student_id)
          AND (%(test_ids)s::integer[] IS NULL OR test_id = ANY(%(test_ids)s::integer[]))
        ORDER BY student_id, test_id
        FOR UPDATE
        """, {"student_id": student_id, "test_ids": test_ids},
    ).fetchall()
    questions_by_test = {}
    for run in expired:
        if run["test_id"] not in questions_by_test:
            questions_by_test[run["test_id"]] = load_questions(db, run["test_id"])
        finish_run(db, run, questions_by_test[run["test_id"]], run["answers"], run["expires_at"])


def read_selections(questions):
    answers = {}
    for question in questions:
        raw = request.form.get(f"q{question['id']}")
        if raw is not None:
            option = next((o for o in question["options"] if str(o["id"]) == raw), None)
            if option is None:
                abort(400, "Вариант ответа не относится к вопросу.")
            answers[str(question["id"])] = option["id"]
    return answers


@app.route("/student/tests/<int:test_id>", methods=["GET", "POST"])
@role_required("student")
def take_test(test_id):
    student_id = session["user_id"]
    action = request.form.get("action") if request.method == "POST" else None
    saving = action == "save"

    def show_result(attempt_id):
        location = url_for("result", attempt_id=attempt_id)
        return {"result": location} if saving else redirect(location)

    with connect() as db:
        test = db.execute(
            """
            SELECT t.*, EXISTS (
                SELECT 1 FROM group_students WHERE group_id = t.group_id AND student_id = %s
            ) AS group_member
            FROM tests t WHERE t.id = %s AND t.published
            """, (student_id, test_id),
        ).fetchone()
        if not test:
            abort(404)
        attempt = find_attempt(db, student_id, test_id)
        if attempt:
            return show_result(attempt["id"])

        run = db.execute(
            "SELECT * FROM test_runs WHERE student_id = %s AND test_id = %s FOR UPDATE",
            (student_id, test_id),
        ).fetchone()
        if run is None:
            if test["group_id"] is not None and not test["group_member"]:
                abort(404)
            now = datetime.now(timezone.utc)
            if test["due_at"] and test["due_at"] <= now:
                flash("Срок сдачи этого теста прошёл.")
                return redirect(url_for("student"))
            if request.method != "POST":
                return render_template("page.html", page="start", title=test["title"], test=test)
            if action != "start":
                abort(409, "Сначала начните тест со страницы задания.")
            limits = [test["due_at"]] if test["due_at"] else []
            if test["duration_minutes"]:
                limits.append(now + timedelta(minutes=test["duration_minutes"]))
            db.execute(
                """
                INSERT INTO test_runs (student_id, test_id, expires_at) VALUES (%s, %s, %s)
                ON CONFLICT (student_id, test_id) DO NOTHING
                """, (student_id, test_id, min(limits, default=None)),
            )
        if action == "start":
            return redirect(url_for("take_test", test_id=test_id), code=303)

        attempt = find_attempt(db, student_id, test_id)
        if attempt:
            return show_result(attempt["id"])
        questions = load_questions(db, test_id)
        now = datetime.now(timezone.utc)
        expires_at = run["expires_at"]
        if expires_at and now >= expires_at:
            return show_result(finish_run(db, run, questions, run["answers"], expires_at))
        if request.method == "POST":
            selections = read_selections(questions)
            if not saving:
                return show_result(finish_run(db, run, questions, selections, now))
            db.execute(
                "UPDATE test_runs SET answers = answers || %s WHERE student_id = %s AND test_id = %s",
                (Jsonb(selections), student_id, test_id),
            )
            return {"saved": True}

    return render_template(
        "page.html", page="take", title=test["title"], questions=questions, selections=run["answers"],
        remaining_ms=max(1, int((expires_at - now).total_seconds() * 1000)) if expires_at else None,
    )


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
    app.jinja_env.auto_reload = True
    app.run(port=5001)
