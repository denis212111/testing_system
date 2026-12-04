CREATE TABLE IF NOT EXISTS users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('teacher', 'student'))
);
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
