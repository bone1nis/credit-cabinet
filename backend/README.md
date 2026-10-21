# Backend — Кредитный кабинет

ASP.NET Core (.NET 10), PostgreSQL. Обслуживает обе роли — клиента и сотрудника банка — по одному API: клиент подаёт заявку, система проверяет и оценивает её, банк принимает решение, клиент видит результат. Архитектура, статусы и модель данных — в [docs/architecture.md](../docs/architecture.md), контракт с ML — в [docs/ml-contract.md](../docs/ml-contract.md).

## Запуск

### Всё вместе (Docker)

Из корня репозитория:

```bash
docker compose up --build
```

- Frontend — http://localhost:8081, API — http://localhost:8080, Swagger — http://localhost:8080/swagger.
- Backend работает на встроенных **заглушках** ML (`INTEGRATIONS_MODE=Stub`) — ML-команда подключается позже (см. ниже).

### Только backend, локально

Нужен .NET SDK 10. Если его нет, но есть Docker, любые команды ниже запускайте через `./dotnet.sh` (тот же `dotnet` в контейнере SDK).

```bash
cd backend
dotnet run --project src/CreditCabinet.Api     # http://localhost:8080, база — SQLite в data/credit-cabinet.db
dotnet test                                    # 94 теста
```

Локально используется SQLite (ничего поднимать не нужно), в `docker-compose` — PostgreSQL (`Database:Provider`).

## Тестовые учётные записи

Регистрации нет — клиент «уже заведён» (ответ организаторов).

| Роль | Email | Пароль |
|---|---|---|
| Клиент (ООО «Пекарня Восход») | `client@demo.local` | `client-demo` |
| Сотрудник банка (аналитик) | `analyst@demo.local` | `analyst-demo` |

Вход: `POST /api/auth/login` → `accessToken`; дальше заголовок `Authorization: Bearer …`. Список учётных записей — раздел `Auth:Users` конфигурации.

## Как это работает

1. **Клиент** сохраняет черновик (`PUT /api/applications/{id}/draft`) и отправляет заявку (`POST …/submit`).
2. **Пайплайн** сразу проходит этапы: проверка полноты → обогащение (ЕГРЮЛ, БКИ) → оценка риска → решение по правилам. Исход: одобрено, другие условия, отказ, «нужны данные» или ручная проверка.
3. В **ручной проверке** для заявки готовится черновик ИИ; **сотрудник** принимает решение (`POST …/decision`) — или, если включён симулятор, его принимает симулятор аналитика.
4. **Клиент** отвечает на условия (`POST …/offer-response`) и подписывает договор (`POST …/sign`, имитация).

Любое изменение заявки — через заголовки `If-Match: <версия заявки>` и `Idempotency-Key: <ключ из POST /api/operations>`: повтор команды не создаёт дубликатов, устаревшая версия — `409`. Перед открытием новой формы frontend получает ID у `POST /api/client/application-identity`; запись появляется при первом сохранении с версией `0`. Оба метода требуют JWT, выдача ID заявки доступна только клиенту. Подробности и примеры — в [контракте frontend](../frontend/docs/api-draft.md#выдача-идентификаторов).

## Основные методы

Полное описание — Swagger (`/swagger`, схема `/openapi/v1.json`) и [frontend/docs/api-draft.md](../frontend/docs/api-draft.md); готовая коллекция запросов — [docs/postman](../docs/postman).

| Метод | Кто | Назначение |
|---|---|---|
| `POST /api/auth/login` | все | Вход |
| `GET /api/products` | вошедший | Каталог продуктов (из конфигурации) |
| `GET /api/companies/{inn}` | клиент | Поиск компании (ЕГРЮЛ, мок) |
| `POST /api/recommend` | клиент | Подбор продукта по цели |
| `GET /api/client/applications`, `GET /api/bank/applications` | клиент / банк | Списки заявок (банк не видит черновики) |
| `GET /api/applications/{id}` | владелец / банк | Карточка заявки |
| `PUT …/draft`, `POST …/submit`, `POST …/documents`, `POST …/offer-response`, `POST …/sign` | клиент | Действия по заявке |
| `POST …/decision` | банк | Решение: `approve`, `counter_offer`, `request_documents`, `decline` |
| `POST …/ai-draft` | банк | Подготовить черновик решения (ИИ или правила) |
| `POST …/what-if`, `GET …/advice` | клиент / банк | Калькулятор «а что если», рекомендации клиенту |
| `POST /api/files`, `GET /api/files/{id}/download-url` | вошедший | Загрузка и временная ссылка на скачивание |
| `POST /api/simulator/run`, `POST /api/simulator/generate` | банк | Симулятор аналитика, поток синтетических заявок |
| `POST /api/demo/reset` | вошедший | Сброс демо-данных (если разрешён) |
| `GET /health` | все | Проверка готовности |

Ошибки всегда `{ "code": "...", "message": "...", "fields": {…} }`: `validation_failed` 400, `unauthorized` 401, `forbidden` 403, `not_found` 404, `version_conflict` / `invalid_status` 409, `offer_expired` 422, `precondition_required` 428, `file_rejected` 413/415, `service_unavailable` 503.

## Подключение ML

По умолчанию backend использует встроенные заглушки — они помечены в данных (`scoring.isStub`, версия модели `stub-rules-v0`) и не выдают себя за модель.

Приоритет MVP — **автозаполнение из документов**, один необязательный обработчик от ML-команды. ЕГРЮЛ/БКИ, расчёты и правила остаются в C#; отдельные три ML-приложения удалены из compose.

По умолчанию `DocumentExtraction:Mode=Disabled`: загруженный файл сохраняется, запрос автозаполнения возвращает понятную ошибку 503, пользователь заполняет поля руками. Основной сценарий проходит без запуска модели.

Когда ML-команда реализует обработчик `POST /documents/statement`, в корневом `.env` задайте:

```dotenv
INTEGRATIONS_MODE=Stub
ASSISTANT_MODE=Disabled
DOCUMENT_EXTRACTION_MODE=Http
DOCUMENT_EXTRACTION_URL=http://host.docker.internal:8001
DOCUMENT_EXTRACTION_TIMEOUT_SECONDS=60
```

Затем `docker compose up --build`. Адрес — обработчик документов на хосте (он должен быть доступен контейнеру), **не сама Ollama**. Если backend запущен без Docker, используйте `DocumentExtraction__BaseUrl=http://localhost:8001` и `DocumentExtraction__Mode=Http`. Конкретный порт выбирает ML-команда. Таймаут настраивается по измеренному времени работы CPU.

`POST /api/files/{id}/extract-statement` доступен только клиенту-владельцу файла, передаёт байты в ML через multipart и возвращает предложения. Анкету и статус не меняет. Отрицательные/чрезмерные суммы, отсутствие источника и годовые значения без полного годового периода отклоняются. `null` остаётся отсутствующим значением, не превращается в 0. В HTTP-режиме при сбое демо-данные не подставляются.

Формат запроса и ответа — [контракт](../docs/ml-contract.md). Код чтения PDF/OCR/LLM ещё не реализован: он остаётся задачей ML-команды. Новая интеграция проверяется тестовыми ответами, а не настоящей моделью.

Прежние клиенты обогащения/скоринга (`Integrations:Mode=Http`) и ассистента (`Integrations:Assistant:Mode=Http`) сохранены как необязательные расширения. Они не нужны для документов. Клиент ассистента ожидает `/assistant/review` и `/assistant/advice`, напрямую с Ollama несовместим. Сбой обязательного HTTP-этапа оставляет заявку на повторе; сбой необязательного ассистента при `FallbackToRules` даёт текст по правилам. Никакого обязательства ML-команды реализовать весь расширенный протокол нет.

## Конфигурация

`appsettings.json` или переменные окружения (`Раздел__Ключ`, например `Decision__MaxDebtLoad=0.3`).

| Раздел | Что настраивает |
|---|---|
| `Database` | `Provider` (`Sqlite`/`Postgres`), строка подключения |
| `Auth` | Ключ подписи токенов (`JwtKey`, в Production обязателен свой), срок токена, тестовые пользователи |
| `DocumentExtraction` | Независимое автозаполнение: Disabled/Http, BaseUrl одного обработчика документов, TimeoutSeconds |
| `Integrations` | Режим `Stub`/`Http`, адреса и таймауты ML, режим ассистента и запасной вариант по правилам |
| `Decision` | Пороги зон оценки, допустимая долговая нагрузка, отношение суммы к выручке, стоп-факторы, срок ответа клиента |
| `LoanProducts` | Каталог: суммы, сроки, ставки, документы, цели. **Реальные условия вносит аналитик** — сейчас ориентир прототипа |
| `Pipeline`, `Simulator` | Фоновый обработчик, повторы после сбоя, симулятор аналитика (`Enabled`, `DelaySeconds`) |
| `Storage`, `Demo`, `Cors` | Папка и лимит файлов, демо-данные и сброс, разрешённые origin |

Неверная конфигурация (пороги не по порядку, некорректный продукт, неизвестная роль, короткий ключ) останавливает запуск с понятной ошибкой.

## Структура

```
backend/
  src/CreditCabinet.Domain/   домен: заявка, статусная машина, движок решений, расчёты, валидация (без EF и HTTP)
  src/CreditCabinet.Api/      эндпоинты, DTO, EF Core, клиенты ML (Http и заглушки), пайплайн, фон
  tests/CreditCabinet.Tests/  юнит-, интеграционные и контрактные тесты
  Dockerfile  dotnet.sh  CreditCabinet.slnx
```

## Что не реализовано

Реальные ЕГРЮЛ/БКИ и скоринг (заглушки или ML-сервисы), распознавание выписки (контракт описан, backend метод пока не вызывает), подписание и выдача денег (имитация), миграции EF (схема создаётся при старте), email/SMS (по условиям кейса не нужны). Docker: стадия сборки образа backend (`restore` + `publish`) и образа frontend проверены; финальные стадии (`mcr.microsoft.com/dotnet/aspnet`, `nginx`) и `docker compose up --build` целиком на этой машине не запускались — их нужно один раз проверить на чистой машине.
