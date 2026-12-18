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

ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_hash TEXT;
ALTER TABLE study_groups ADD COLUMN IF NOT EXISTS invite_code TEXT
    DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS group_invites ON study_groups(invite_code);

ALTER TABLE tests ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE tests ADD COLUMN IF NOT EXISTS shuffle BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE tests ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 1
    CHECK (max_attempts BETWEEN 1 AND 10);
ALTER TABLE tests ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ DEFAULT now();

-- В старых базах имя ограничения могло отличаться.
DO $$
DECLARE old_key record;
BEGIN
  FOR old_key IN
    SELECT conname FROM pg_constraint
    WHERE conrelid='attempts'::regclass AND contype='u'
      AND pg_get_constraintdef(oid) IN ('UNIQUE (student_id, test_id)', 'UNIQUE (test_id, student_id)')
  LOOP
    EXECUTE format('ALTER TABLE attempts DROP CONSTRAINT %I', old_key.conname);
  END LOOP;
END $$;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS attempt_no INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS attempt_numbers ON attempts(student_id, test_id, attempt_no);
ALTER TABLE test_runs ADD COLUMN IF NOT EXISTS attempt_no INTEGER NOT NULL DEFAULT 1;
ALTER TABLE test_runs ADD COLUMN IF NOT EXISTS question_order INTEGER[];
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS question_order INTEGER[];

CREATE TABLE IF NOT EXISTS favorites (
    student_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    test_id INTEGER REFERENCES tests(id) ON DELETE CASCADE,
    PRIMARY KEY (student_id, test_id)
);
CREATE TABLE IF NOT EXISTS notification_reads (
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    event_key TEXT NOT NULL,
    PRIMARY KEY (user_id, event_key)
);
CREATE TABLE IF NOT EXISTS question_bank (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    labels TEXT[] NOT NULL,
    correct INTEGER NOT NULL CHECK (correct BETWEEN 0 AND 2)
);

CREATE TABLE IF NOT EXISTS editor_drafts (
    teacher_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    slot TEXT NOT NULL,
    test_id INTEGER REFERENCES tests(id) ON DELETE CASCADE,
    payload JSONB NOT NULL,
    PRIMARY KEY (teacher_id, slot)
);

-- Одно учреждение на установку. Все существующие записи сохраняются.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK(role IN ('student','teacher','admin'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS organization (
  id integer PRIMARY KEY CHECK(id=1),
  name text NOT NULL DEFAULT 'Зачёт',
  logo text NOT NULL DEFAULT ''
);
INSERT INTO organization(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS faculties (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS programs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  faculty_id integer NOT NULL REFERENCES faculties(id),
  name text NOT NULL,
  UNIQUE(faculty_id,name)
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS program_id integer REFERENCES programs(id);
CREATE TABLE IF NOT EXISTS audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor integer NOT NULL REFERENCES users(id),
  action text NOT NULL,
  target text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS feedback text NOT NULL DEFAULT '';
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS feedback_at timestamptz;
ALTER TABLE tests ADD COLUMN IF NOT EXISTS folder text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS test_versions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  test_id integer NOT NULL REFERENCES tests(id),
  action text NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS versions_by_test ON test_versions(test_id,id DESC);

-- Разные форматы заданий, варианты и настройки оценивания.
ALTER TABLE questions ADD COLUMN IF NOT EXISTS spec jsonb NOT NULL DEFAULT '{}';
DROP INDEX IF EXISTS one_correct_option;
CREATE INDEX IF NOT EXISTS options_by_question ON answer_options(question_id,id);
CREATE INDEX IF NOT EXISTS questions_by_test ON questions(test_id,id);
CREATE INDEX IF NOT EXISTS attempts_by_test ON attempts(test_id,id);
ALTER TABLE question_bank DROP CONSTRAINT IF EXISTS question_bank_correct_check;
ALTER TABLE question_bank ADD COLUMN IF NOT EXISTS spec jsonb NOT NULL DEFAULT '{}';
ALTER TABLE tests ADD COLUMN IF NOT EXISTS rules jsonb NOT NULL DEFAULT '{}';
ALTER TABLE tests ADD COLUMN IF NOT EXISTS opens_at timestamptz;
CREATE TABLE IF NOT EXISTS test_groups (
  test_id integer REFERENCES tests(id) ON DELETE CASCADE,
  group_id integer REFERENCES study_groups(id),
  PRIMARY KEY (test_id,group_id)
);
INSERT INTO test_groups SELECT id,group_id FROM tests WHERE group_id IS NOT NULL ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS extensions (
  test_id integer REFERENCES tests(id) ON DELETE CASCADE,
  student_id integer REFERENCES users(id),
  until_at timestamptz NOT NULL,
  PRIMARY KEY (test_id,student_id)
);
ALTER TABLE test_runs ADD COLUMN IF NOT EXISTS flags integer[] NOT NULL DEFAULT '{}';
ALTER TABLE test_runs ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0;
ALTER TABLE student_answers ADD COLUMN IF NOT EXISTS response jsonb;
ALTER TABLE student_answers ADD COLUMN IF NOT EXISTS awarded integer CHECK(awarded>=0);
ALTER TABLE student_answers ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS pending boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS question_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id integer NOT NULL REFERENCES users(id),
  image bytea NOT NULL
);
CREATE TABLE IF NOT EXISTS web_sessions (
  sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamp(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expire ON web_sessions(expire);
CREATE TABLE IF NOT EXISTS service_keys (
  name text PRIMARY KEY, secret text NOT NULL
);
