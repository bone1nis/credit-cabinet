# VPS: обновление исходниками из ZIP

Тестовый адрес: https://alfanav.ru (http перенаправляется на https; прежний http://95.163.19.9 работал до подключения HTTPS). Проект Compose — `alpha-hack`; снаружи порты 80 и 443 держит Caddy (сертификат Let's Encrypt выпускается и продлевается сам, конфиг — `deploy/Caddyfile`), он проксирует на frontend, `/api` проксируется к backend. PostgreSQL/API не публикуют портов хоста. Portainer :9000 — отдельный сервис, его не трогаем. Это публичное демо с синтетикой и двумя тестовыми ролями, не настоящий банковский кабинет.

## Что именно отправляем

Архив содержит текущие исходники, тесты, lock-файл, Dockerfile/Compose, документацию и примеры env. Git при сборке/запуске не нужен. Пакеты и базовые Docker-образы скачиваются обычным образом. Это исходники, не готовые образы для полностью офлайн-машины.

Архиватор не использует `git archive`: берёт и новые ещё не закоммиченные файлы из разрешённых папок. Не включает `.git`, node_modules, dist, bin/obj, runtime-БД/файлы, приватные env/ключи и кеши. Исходники `backend/src/CreditCabinet.Api/Data/` сохраняются. Встроены манифест SHA-256 каждого файла и отдельная контрольная сумма ZIP. Проверка исключает известные приватные пути/расширения; она не заменяет проверку, что секрет не был вручную вставлен в исходник.

## 1. Создать архив локально

Из корня проекта, Python 3.9+ (дополнительные пакеты не нужны):

```sh
python3 deploy/package_release.py --output release/credit-cabinet-source.zip
python3 deploy/package_release.py --verify release/credit-cabinet-source.zip
```

Если такой ZIP уже есть, скрипт откажется его перезаписывать. Для следующего выпуска выберите новое имя и используйте его во всех командах ниже. `release/` не попадает в Git и в следующий архив. Перед отправкой текущей версии пройдите проверку полного стека из распакованного архива по инструкциям проверки API ниже.

## 2. Передать ZIP на VPS

На сервере нужны Docker Engine + Compose plugin, Python 3.9+ и unzip. Git, Node, pnpm и .NET на самом VPS для сборки не требуются: сборка внутри Docker.

```sh
ssh -F /dev/null -i ~/.ssh/alpha_cloud root@95.163.19.9 'mkdir -p /opt/alpha-hack/uploads /opt/alpha-hack/releases'
scp -F /dev/null -i ~/.ssh/alpha_cloud release/credit-cabinet-source.zip release/credit-cabinet-source.zip.sha256 root@95.163.19.9:/opt/alpha-hack/uploads/
ssh -F /dev/null -i ~/.ssh/alpha_cloud root@95.163.19.9
```

Дальнейшие команды — в этой SSH-сессии. Этот документ сам ничего на VPS не отправляет.

## 3. Проверить и распаковать отдельно от работающих исходников

```sh
set -eu
cd /opt/alpha-hack/uploads
sha256sum -c credit-cabinet-source.zip.sha256
release_dir=/opt/alpha-hack/releases/credit-cabinet-20261021
mkdir "$release_dir"
unzip -q credit-cabinet-source.zip -d "$release_dir"
python3 "$release_dir/deploy/package_release.py" --verify /opt/alpha-hack/uploads/credit-cabinet-source.zip
```

Имя каталога выпуска должно быть новым. Не распаковываем поверх старого дерева: иначе удалённые исходники, например старый UUID helper, могут остаться на сервере.

## 4. Env и постоянные данные

При обновлении используйте уже существующий `/opt/alpha-hack/.env.vps`, не заменяйте его локальным файлом. В нём `POSTGRES_PASSWORD`, независимый `JWT_KEY` (не менее 32 символов), `HTTP_PORT=80`; права 600. Не меняйте пароль инициализированной БД простым редактированием env.

Только для первого развёртывания, когда `.env.vps` отсутствует:

```sh
test ! -e /opt/alpha-hack/.env.vps
install -m 600 "$release_dir/deploy/.env.example" /opt/alpha-hack/.env.vps
nano /opt/alpha-hack/.env.vps
```

В редакторе заполните два независимых значения пароля/ключа, полученных через `openssl rand -hex 32`. Не оставляйте поля пустыми. Конфигурация проверяется без печати секретов:

```sh
docker compose --env-file /opt/alpha-hack/.env.vps -f "$release_dir/deploy/compose.vps.yml" config --quiet
```

Тома `alpha-hack_pgdata` и `alpha-hack_files` остаются теми же при смене каталога исходников: имя Compose-проекта фиксировано в YAML. Не запускать `down --volumes` или глобальную очистку томов. Схема PostgreSQL ведётся миграциями EF Core и применяется автоматически при старте API (старая база без истории приводится к начальной миграции сама). Перед миграцией, меняющей данные, сделайте резервную копию тома `pgdata`.

## 5. Собрать и переключить выпуск

Сборки выполняются последовательно: VPS рассчитан на ограниченную память.

```sh
docker compose --env-file /opt/alpha-hack/.env.vps -f "$release_dir/deploy/compose.vps.yml" build backend
docker compose --env-file /opt/alpha-hack/.env.vps -f "$release_dir/deploy/compose.vps.yml" build frontend
docker compose --env-file /opt/alpha-hack/.env.vps -f "$release_dir/deploy/compose.vps.yml" up -d --wait --wait-timeout 180
docker compose --env-file /opt/alpha-hack/.env.vps -f "$release_dir/deploy/compose.vps.yml" restart frontend
docker compose --env-file /opt/alpha-hack/.env.vps -f "$release_dir/deploy/compose.vps.yml" up -d --wait --wait-timeout 180
curl --fail --retry 10 --retry-delay 2 --retry-all-errors --connect-timeout 5 --max-time 10 --retry-max-time 60 http://127.0.0.1/health
ln -sfnT "$release_dir" /opt/alpha-hack/current
```

Frontend перезапускается для обновления адреса backend в nginx после замены контейнера. Обновлять frontend/backend вместе: ID выдаются `/api/operations` и `/api/client/application-identity`, банковский порог — `/api/credit-policy`.

Затем открыть сайт и пройти: текущая заявка → подписание → выдача → новая заявка. Проверить также пустой список, дозапрос и обе роли. Статус/логи после успешного переключения:

```sh
docker compose --env-file /opt/alpha-hack/.env.vps -f /opt/alpha-hack/current/deploy/compose.vps.yml ps
docker compose --env-file /opt/alpha-hack/.env.vps -f /opt/alpha-hack/current/deploy/compose.vps.yml logs --tail=100 backend
```

## Локально и на VPS — один путь

Локально: из распакованного корня `docker compose up --build`, сайт `http://localhost:8081`, API :8080. На VPS тот же код и HTTP `/api`, режимы Stub/Assistant Disabled/DocumentExtraction Disabled/Simulator false, одинаковый seed и запрет сброса по умолчанию. Отличаются адрес/порты, секреты, ограничения ресурсов и уже накопленные данные. `pnpm dev` тоже по умолчанию HTTP с прокси на localhost:8080; автономного frontend mock нет.

Когда обработчик выписки будет готов, в обоих env одинаково задаются `DOCUMENT_EXTRACTION_MODE=Http`, `DOCUMENT_EXTRACTION_URL` и таймаут. `host.docker.internal` направлен на хост VPS; указывать нужно адрес обработчика `/documents/statement`, не URL самой Ollama. По умолчанию модель не нужна и ручной путь работает.

## Возврат к прошлому выпуску

Не удаляйте предыдущие каталоги до проверки. Чтобы вернуться, задайте `release_dir` равным прежнему каталогу и повторите последовательные build/backend, build/frontend, up, restart/frontend и health из пункта 5. Это возврат кода с теми же томами, не восстановление БД. Для выпуска с изменением схемы такой откат без отдельного плана недостаточен.

После обновления проверьте health и пользовательский сценарий; наличие инструкции не означает, что новый выпуск уже развёрнут.

## Публикация из GitHub Actions

Прежняя запись «площадка не выбрана» устарела. Репозиторий — `bone1nes/credit-cabinet`, VPS известен; workflow `.github/workflows/deploy.yml` теперь подготовлен. Он запускается при push в main (затрагивающем продукт/документацию/деплой) или через Actions → deploy-vps → Run workflow на main. Сначала проходят lint/typecheck/unit/e2e/build frontend, backend tests и проверки упаковщика; после этого проходит одноразовый Docker/Postgres прогон четырёх исходов и сохранности после перезапуска, затем ZIP доставляется в отдельный каталог VPS и выполняется `deploy/apply_release.sh`. Тома и `.env.vps` остаются на сервере.

В Settings → Secrets and variables → Actions репозитория или environment `vps` нужны:

- `VPS_SSH_KEY` — приватный SSH-ключ, которому сервер разрешает подключение для выкладки. Наличие файла `~/.ssh/alpha_cloud` на Mac не означает, что он доступен GitHub runner. Ключ в код/ZIP не добавляется.
- `VPS_KNOWN_HOSTS` — доверенная запись ключа хоста VPS для StrictHostKeyChecking. Используйте уже проверенную known_hosts-запись; не отключайте проверку.

Необязательные Actions variables: VPS_HOST (default 95.163.19.9), VPS_USER (root), VPS_PORT (22). Путь /opt/alpha-hack и серверный env соответствуют этой инструкции. Пользователь SSH должен иметь доступ к этому каталогу и Docker. На сервере нужны unzip и Python 3.9+.

У workflow только чтение репозитория, публикация не запускается из PR; `.env.vps` не передаётся в Actions. Одна выкладка выполняется за раз. Если сборка не прошла, `apply_release.sh` не начинает `up` и не меняет ссылку current; если ошибка после переключения контейнеров, workflow завершается с ошибкой, возврат кода — по разделу выше. Это не транзакционный откат БД.

Состояние после первого запуска Actions: frontend (19 e2e), backend (106 тестов) и проверки доставки прошли. Integration остановилась на первом входе с nginx 502: корневой Compose ещё не проверял готовность HTTP. Добавлены healthcheck frontend через `/health` (проверяет и API), ограниченное ожидание готовности и логи стека при сбое. Для подтверждения публикации нужен новый успешный Actions-run; SSH-публикация в этом запуске не выполнялась.

Официальные справки: [workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) и [Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets).

## Повторить проверку настоящего API локально

Только на одноразовом локальном стеке с PostgreSQL, не на VPS: скрипт создаёт синтетические заявки и файлы.

```sh
python3 deploy/smoke_api.py --base-url http://localhost:8081 --record /tmp/alpha-smoke-state.json
# Перезапустить только этот проверочный Compose-проект, дождаться health.
python3 deploy/smoke_api.py --base-url http://localhost:8081 --verify-state /tmp/alpha-smoke-state.json
```

Живой браузер (из frontend, после запуска одноразового стека):

```sh
LIVE_BASE_URL=http://localhost:8081 pnpm test:e2e:live
```

Это отдельный прогон без подмен ответов; обычный `pnpm test:e2e` проверяет UI на изолированных HTTP-fixture и не запускает живой тест автоматически.

## Резервная копия и восстановление

- `deploy/backup.sh [compose-project] [каталог]` — `pg_dump` (custom) и архив тома файлов клиентов в каталог `<project>-<UTC-время>` с `SHA256SUMS`. Ничего не останавливает и не меняет. Для VPS проект — `alpha-hack`, для локального стека — `credit-cabinet`.
- `deploy/restore.sh <каталог-копии> <compose-project>` — проверяет суммы и восстанавливает БД (с перезаписью) и файлы в указанный проект. Перед восстановлением остановите backend проекта, после — запустите.
- Проверено 22.10.2026 на одноразовом стеке: копия локальной БД восстановлена, число заявок и история миграций совпали, API отвечает. Расписание (cron) на VPS не настроено; рекомендация — ежедневно и перед каждой выкладкой с миграцией, копии хранить вне сервера.
- Секреты: демо-пароли из репозитория допустимы для публичного демо с синтетикой; в Production backend напоминает о них в логе. Для реальных данных задайте `Auth__Users__N__Password` и `Auth__JwtKey` через окружение.

## Сброс демо-данных на VPS

`deploy/reset_demo_data.sh` очищает заявки, историю, операции и загруженные файлы (пользователи остаются), затем перезапускает backend: сидеры заново создают демо-заявки (при `Demo__SeedDemoData=true` и пустой таблице `Applications`). Перед очисткой скрипт делает копию БД в `/opt/alpha-hack`, показывает, сколько строк будет удалено, и требует ввести `yes`. Запуск на VPS:

```sh
/opt/alpha-hack/current/deploy/reset_demo_data.sh
```

Том PostgreSQL и схема не затрагиваются; откат — из резервной копии `backup-before-reset-*.sql`. Скрипт проверен на одноразовом локальном стеке (отказ, подтверждение, повторное создание демо-данных); на боевом VPS он ещё не запускался.

## Краш-тест денежных потоков

VPS Compose включает отдельный внутренний `ml-cashflow` (Python stdlib, 256 MiB, без публичного порта). Пакет исходников включает `ml/`; release-скрипт явно пересобирает Python-образ перед `up`, поэтому изменения расчёта не остаются в старом контейнере. `CASHFLOW_MODE=Disabled` отключает вызовы со стороны backend, `CASHFLOW_TIMEOUT_SECONDS` задаёт таймаут (по умолчанию 10). Ошибка ML не останавливает основной кредитный путь. Эти изменения конфигурации сами не выполняют публикацию или обновление VPS.

## ML-чат
В релиз входит ml/assistant; apply_release.sh отдельно пересобирает ml-chat. До следующего запуска deploy/compose.vps.yml добавьте в .env.vps случайный CHAT_SERVICE_TOKEN длиной ≥32 (общий backend/ML). CHAT_LLM_URL по умолчанию http://host.docker.internal:11434/v1; локальный runtime/веса ставятся отдельно, см. ../ml/assistant/README.md. Без LLM чат явно показывает шаблон, с CHAT_MODE=Disabled backend возвращает 503 без влияния на кредитный процесс. Ни service token, ни веса/кэши не входят в ZIP. Compose config не подтверждает сборку или доступность runtime. Публичный стенд автоматически этим изменением не обновлялся.


## HTTPS (Caddy)

Условия: A-записи `alfanav.ru` и `www.alfanav.ru` указывают на IP сервера; на сервере и в файрволе хостинга открыты 80 и 443 (порт 80 нужен для выпуска сертификата). `HTTP_PORT` в `.env.vps` больше не используется: frontend не публикует порт, наружу выходит только Caddy.

Первый выпуск: после `docker compose ... up -d --wait` посмотрите `docker compose ... logs caddy` — должны быть строки про получение сертификата. Проверка: `curl -I https://alfanav.ru`. Сертификаты лежат в томе `caddy_data` — не удаляйте его без нужды (лимит Let's Encrypt на выпуски). Проверки здоровья на сервере идут по `http://127.0.0.1/health`, это отдельный блок в `Caddyfile`. Если домен поменяется — исправьте имя в `Caddyfile` и перезапустите `caddy`.
