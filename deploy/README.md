# Тестовый VPS

Адрес: http://95.163.19.9, каталог `/opt/alpha-hack`. Только синтетические данные:
это HTTP-стенд с демонстрационным переключением ролей, без внешней авторизации.
Portainer работает отдельно на порту 9000 и не входит в этот Compose-проект.

Конфигурация: `deploy/compose.vps.yml`, имя проекта `alpha-hack`.
Снаружи открыт только frontend на порту 80; nginx проксирует `/api` к backend.
PostgreSQL и backend не публикуют порты хоста. LLM и извлечение документов
выключены, действуют явно обозначенные заглушки C#. Сброс демо-данных отключён.
Тестовые роли: `client@demo.local / client-demo` и
`analyst@demo.local / analyst-demo`; интерфейс входит автоматически при выборе роли.

Секреты хранятся только на сервере в `.env.vps` с правами 600: два независимых
случайных значения `POSTGRES_PASSWORD` и `JWT_KEY`. Не менять пароль уже
инициализированной БД простым редактированием env: сначала нужна смена пароля в БД.
Не выводить `docker compose config` или `docker inspect` в общие логи: они содержат секреты.

Тома `alpha-hack_pgdata` и `alpha-hack_files` сохраняют БД и загруженные файлы.
Контейнеры имеют `restart: unless-stopped`, Docker включён в автозапуск.
Лимиты памяти: БД 512 МБ, backend 768 МБ, nginx 128 МБ; логи ротируются.
Собирать сервисы последовательно, чтобы уложиться в 4 ГБ ОЗУ.

## Обновление с Mac

Из корня локального проекта (без `--delete`, чтобы не затронуть серверные файлы):

```sh
rsync -az --exclude-from=deploy/sync-excludes.txt \
  -e 'ssh -F /dev/null -i ~/.ssh/alpha_cloud -o IdentitiesOnly=yes' \
  ./ root@95.163.19.9:/opt/alpha-hack/
ssh -F /dev/null -i ~/.ssh/alpha_cloud root@95.163.19.9
```

На сервере:

```sh
cd /opt/alpha-hack
docker compose --env-file .env.vps -f deploy/compose.vps.yml build backend
docker compose --env-file .env.vps -f deploy/compose.vps.yml build frontend
docker compose --env-file .env.vps -f deploy/compose.vps.yml up -d --wait
```

Перезапуск frontend при обновлении backend обновляет разрешённый nginx адрес
контейнера backend:

```sh
docker compose --env-file .env.vps -f deploy/compose.vps.yml restart frontend
curl --fail http://127.0.0.1/health
```

Не выполнять `down --volumes`, `docker system prune --volumes` или команды,
затрагивающие чужие контейнеры. До изменения схемы БД делать резервную копию.

## Состояние и логи

```sh
cd /opt/alpha-hack
docker compose --env-file .env.vps -f deploy/compose.vps.yml ps
docker compose --env-file .env.vps -f deploy/compose.vps.yml logs --tail=100 -f
docker compose --env-file .env.vps -f deploy/compose.vps.yml logs --tail=100 backend
```

Для проверки сохранности данных можно перезапустить только этот проект:

```sh
docker compose --env-file .env.vps -f deploy/compose.vps.yml restart
```
