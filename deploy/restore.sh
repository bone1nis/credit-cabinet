#!/usr/bin/env bash
# Восстановление из резервной копии, созданной deploy/backup.sh, в УКАЗАННЫЙ проект (БД будет перезаписана).
# Использование: deploy/restore.sh <каталог-копии> <compose-project>
# Перед запуском остановите backend проекта (docker compose -p <project> stop backend) и запустите после.
set -euo pipefail
dir="${1:?каталог копии}"
project="${2:?compose-project}"
(cd "$dir" && shasum -a 256 -c SHA256SUMS)

db="$(docker ps --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=db" --format '{{.Names}}' | head -n1)"
[ -n "$db" ] || { echo "Контейнер БД проекта $project не найден" >&2; exit 1; }

docker exec -i "$db" pg_restore -U credit_cabinet -d credit_cabinet --clean --if-exists --no-owner < "$dir/db.dump"
echo "БД восстановлена из $dir/db.dump"

backend="$(docker ps -a --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=backend" --format '{{.Names}}' | head -n1)"
if [ -f "$dir/files.tar" ] && [ -n "$backend" ]; then
  docker run --rm --volumes-from "$backend" -i alpine sh -c 'tar -C /data -xf -' < "$dir/files.tar"
  echo "Файлы восстановлены из $dir/files.tar"
fi
