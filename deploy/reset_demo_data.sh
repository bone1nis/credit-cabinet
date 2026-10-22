#!/usr/bin/env bash
# Сброс демо-данных на VPS: заявки, история, операции и загруженные файлы.
# Пользователи (Users) не трогаются. После перезапуска backend сидеры заново создают демо-заявки
# (это работает, пока Demo__SeedDemoData=true и таблица Applications пуста).
#
# Запуск на VPS (из любой папки):  /opt/alpha-hack/current/deploy/reset_demo_data.sh
# Скрипт: 1) делает резервную копию, 2) показывает, что будет удалено, 3) просит ввести "yes",
# 4) очищает, 5) перезапускает backend и проверяет /health.
#
# Переопределения (для проверки на другом стеке):
#   ENV_FILE        файл окружения Compose         (по умолчанию /opt/alpha-hack/.env.vps)
#   COMPOSE_CMD     полная команда docker compose  (по умолчанию с ENV_FILE и compose.vps.yml рядом со скриптом)
#   BACKUP_DIR      куда сохранить копию БД        (по умолчанию /opt/alpha-hack)
#   HEALTH_URL      адрес проверки после запуска   (по умолчанию http://127.0.0.1:80/health)
#   DB_USER, DB_NAME  пользователь и база PostgreSQL (credit_cabinet / credit_cabinet)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-/opt/alpha-hack/.env.vps}"
COMPOSE_CMD="${COMPOSE_CMD:-docker compose --env-file $ENV_FILE -f $SCRIPT_DIR/compose.vps.yml}"
BACKUP_DIR="${BACKUP_DIR:-/opt/alpha-hack}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:80/health}"
DB_USER="${DB_USER:-credit_cabinet}"
DB_NAME="${DB_NAME:-credit_cabinet}"

# </dev/null: docker не должен читать ввод пользователя (иначе он съест ответ "yes")
psql_q() { $COMPOSE_CMD exec -T db psql -U "$DB_USER" -d "$DB_NAME" -At -c "$1" </dev/null; }

echo "== Состояние БД до очистки =="
$COMPOSE_CMD ps --status running --services </dev/null | grep -qx db || { echo "Контейнер db не запущен. Прерываю."; exit 1; }
before_apps="$(psql_q 'select count(*) from "Applications"')"
before_hist="$(psql_q 'select count(*) from "StatusHistory"')"
before_files="$(psql_q 'select count(*) from "Files"')"
before_ops="$(psql_q 'select count(*) from "Operations"')"
users="$(psql_q 'select count(*) from "Users"')"
echo "  Заявки (Applications):        $before_apps"
echo "  Записи истории (StatusHistory): $before_hist"
echo "  Файлы (Files):                $before_files"
echo "  Операции (Operations):        $before_ops"
echo "  Пользователи (Users):         $users  (останутся)"
echo
echo "Будет удалено: все заявки, история, файлы и операции, а также байты файлов в томе /data/files."
echo "Не будут затронуты: пользователи, схема БД, том PostgreSQL, остальные тома."
echo

read -r -p 'Для продолжения введите "yes": ' answer
if [ "$answer" != "yes" ]; then
  echo "Отменено, ничего не изменено."
  exit 1
fi

echo
echo "== 1/4 Резервная копия =="
mkdir -p "$BACKUP_DIR"
backup="$BACKUP_DIR/backup-before-reset-$(date +%Y%m%d-%H%M%S).sql"
$COMPOSE_CMD exec -T db pg_dump -U "$DB_USER" "$DB_NAME" </dev/null > "$backup"
[ -s "$backup" ] || { echo "Копия пустая, прерываю до очистки."; rm -f "$backup"; exit 1; }
echo "  Сохранено: $backup ($(wc -c < "$backup") байт)"

echo "== 2/4 Очистка таблиц =="
psql_q 'TRUNCATE TABLE "Operations", "Applications", "Files" CASCADE' >/dev/null
echo "  Готово (StatusHistory удалена каскадом, Users не тронута)"

echo "== 3/4 Файлы клиентов в томе =="
$COMPOSE_CMD exec -T backend sh -c 'find /data/files -mindepth 1 -delete 2>/dev/null || true' </dev/null
echo "  Готово"

echo "== 4/4 Перезапуск backend: сидеры создадут демо-заявки =="
$COMPOSE_CMD restart backend >/dev/null </dev/null
ok=""
for i in $(seq 1 60); do
  if curl -fsS -m 3 "$HEALTH_URL" >/dev/null 2>&1; then ok=1; break; fi
  sleep 3
done
[ -n "$ok" ] || { echo "Backend не ответил на $HEALTH_URL за 3 минуты. Смотрите: $COMPOSE_CMD logs --tail=100 backend"; exit 1; }

echo
echo "== Состояние БД после =="
echo "  Заявки:   $(psql_q 'select count(*) from "Applications"')"
echo "  История:  $(psql_q 'select count(*) from "StatusHistory"')"
echo "  Файлы:    $(psql_q 'select count(*) from "Files"')"
echo "  Пользователи: $(psql_q 'select count(*) from "Users"')"
echo
echo "Готово. Откат (при необходимости): psql из резервной копии $backup"
