#!/bin/sh
set -eu

: "${DATABASE_URL:?Укажите DATABASE_URL для серверной PostgreSQL}"
: "${SECRET_KEY:?Укажите постоянный SECRET_KEY}"

export SESSION_COOKIE_SECURE=1
python -m flask --app app init-db
exec python -m gunicorn --bind "0.0.0.0:${PORT:-8000}" --threads 4 app:app
