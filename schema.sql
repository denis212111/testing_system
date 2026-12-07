CREATE TABLE IF NOT EXISTS users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('teacher', 'student'))
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS profiles (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL DEFAULT '' CHECK (char_length(full_name) <= 100),
    institution TEXT NOT NULL DEFAULT '' CHECK (char_length(institution) <= 120),
    about TEXT NOT NULL DEFAULT '' CHECK (char_length(about) <= 500),
    avatar BYTEA
);

CREATE TABLE IF NOT EXISTS auth_limits (
    scope TEXT NOT NULL,
    subject TEXT NOT NULL,
    attempts INTEGER NOT NULL CHECK (attempts > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (scope, subject)
);
CREATE INDEX IF NOT EXISTS auth_limits_expiry ON auth_limits(expires_at);
CREATE TABLE IF NOT EXISTS tests (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    published BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS questions (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    test_id INTEGER NOT NULL REFERENCES tests(id),
    prompt TEXT NOT NULL,
    UNIQUE (id, test_id)
);
CREATE TABLE IF NOT EXISTS answer_options (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    correct BOOLEAN NOT NULL,
    UNIQUE (id, question_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_correct_option ON answer_options(question_id) WHERE correct;
CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES users(id),
    test_id INTEGER NOT NULL REFERENCES tests(id),
    score INTEGER NOT NULL CHECK (score >= 0),
    total INTEGER NOT NULL CHECK (total > 0 AND score <= total),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (student_id, test_id),
    UNIQUE (id, test_id)
);
CREATE TABLE IF NOT EXISTS student_answers (
    attempt_id INTEGER NOT NULL,
    test_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    option_id INTEGER,
    PRIMARY KEY (attempt_id, question_id),
    FOREIGN KEY (attempt_id, test_id) REFERENCES attempts(id, test_id),
    FOREIGN KEY (question_id, test_id) REFERENCES questions(id, test_id),
    FOREIGN KEY (option_id, question_id) REFERENCES answer_options(id, question_id)
);
CREATE TABLE IF NOT EXISTS study_groups (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id INTEGER NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    UNIQUE (teacher_id, name)
);
CREATE TABLE IF NOT EXISTS group_students (
    group_id INTEGER NOT NULL REFERENCES study_groups(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES users(id),
    PRIMARY KEY (group_id, student_id)
);
ALTER TABLE tests ADD COLUMN IF NOT EXISTS group_id INTEGER REFERENCES study_groups(id);
ALTER TABLE tests ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ;
ALTER TABLE tests ADD COLUMN IF NOT EXISTS duration_minutes INTEGER
    CHECK (duration_minutes BETWEEN 1 AND 180);
ALTER TABLE tests ADD COLUMN IF NOT EXISTS topic TEXT CHECK (char_length(topic) <= 60);

CREATE TABLE IF NOT EXISTS test_runs (
    student_id INTEGER NOT NULL REFERENCES users(id),
    test_id INTEGER NOT NULL REFERENCES tests(id),
    expires_at TIMESTAMPTZ,
    answers JSONB NOT NULL DEFAULT '{}',
    PRIMARY KEY (student_id, test_id)
);
CREATE INDEX IF NOT EXISTS test_runs_expiry ON test_runs(expires_at) WHERE expires_at IS NOT NULL;
