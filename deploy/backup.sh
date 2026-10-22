#!/usr/bin/env bash
# Резервная копия БД (pg_dump, формат custom) и тома файлов клиентов.
# Использование: deploy/backup.sh [compose-project] [каталог-назначения]
# По умолчанию проект credit-cabinet, каталог ./backups. Ничего не останавливает и не меняет в стеке.
set -euo pipefail
project="${1:-credit-cabinet}"
dest="${2:-./backups}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dir="$dest/$project-$stamp"
mkdir -p "$dir"

db="$(docker ps --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=db" --format '{{.Names}}' | head -n1)"
backend="$(docker ps --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=backend" --format '{{.Names}}' | head -n1)"
[ -n "$db" ] || { echo "Контейнер БД проекта $project не найден" >&2; exit 1; }

docker exec "$db" pg_dump -U credit_cabinet -d credit_cabinet --format=custom --no-owner > "$dir/db.dump"
echo "БД: $dir/db.dump ($(wc -c < "$dir/db.dump") байт)"

if [ -n "$backend" ]; then
  docker exec "$backend" tar -C /data -cf - . > "$dir/files.tar"
  echo "Файлы: $dir/files.tar ($(wc -c < "$dir/files.tar") байт)"
fi
(cd "$dir" && shasum -a 256 * > SHA256SUMS)
echo "Готово: $dir"
