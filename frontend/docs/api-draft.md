# Контракт API frontend ↔ backend

Контракт **реализован backend** (`../backend`, C# / ASP.NET Core). Источник истины для точных схем — OpenAPI (`GET /openapi/v1.json`, просмотр — `/swagger`); этот документ — то, на что опирается frontend ([`http-repository.ts`](../src/entities/application/api/http-repository.ts), [`file-repository.ts`](../src/entities/application/api/file-repository.ts)). Меняя одну сторону, меняйте документ, типы ([`types.ts`](../src/entities/application/model/types.ts)) и тесты `ContractShapeTests` в backend.

Формат — JSON, UTF-8, поля в `camelCase`, значения enum — `snake_case` (`manual_review`, `counter_offer`). Суммы — целые рубли, сроки — месяцы, даты — ISO 8601 UTC. Базовый адрес — `VITE_API_BASE_URL` вместе с `/api` (`http://localhost:8080/api`). Пустые значения приходят явными `null` (frontend отличает «не заполнено» от `0`).

## Вход

Регистрации нет: клиент «уже заведён». `POST /auth/login` `{ email, password }` → `{ accessToken, expiresAt, user }`, дальше заголовок `Authorization: Bearer …`. Тестовые учётные записи: `client@demo.local` / `client-demo` (клиент), `analyst@demo.local` / `analyst-demo` (сотрудник банка). Переключатель ролей в демо-панели входит под соответствующей записью ([`entities/session`](../src/entities/session)); токен хранится в памяти вкладки. Роли — `client`, `bank_analyst`; клиент видит только свои заявки, банк — все, кроме черновиков (чужая заявка = `404`).

## Заявка (Application)

| Поле | Тип | Описание |
|---|---|---|
| `id` | string (UUID) | Для нового черновика его выдаёт клиент |
| `number` | string | `КЗ-2026-10507`, присваивает backend |
| `ownership` | `client` \| `other` | `client` — заявка текущего пользователя |
| `product` | `working` \| `equipment` \| `express` | Продукт (каталог — `GET /products`) |
| `status` | Status | См. «Статусы» |
| `version` | integer | Растёт на каждое изменение; основа `If-Match` |
| `form` | ApplicationForm | Анкета |
| `documents` | map `DocumentKey → Attachment` | Приложенные документы |
| `step`, `maxStep` | integer 1–5 | Шаг черновика |
| `createdAt`, `updatedAt`, `submittedAt` | datetime | `submittedAt` — `null` у черновика |
| `history` | HistoryEntry[] | История статусов: время, автор, из какого в какой, текст |
| `offer?` | Offer | Условия банка (`counter_offer` и `approved`); `reason` — `null` у одобрения |
| `decline?` | `{ reasons, comment }` | Отказ |
| `documentRequest?` | `{ documents, comment, requestedAt }` | Запрос документов (`need_docs`) |
| `scoring?` | Scoring | Оценка риска: `score` 0–100, `riskLevel`, `probabilityOfDefault`, `factors` («за»/«против», текст по-русски), `modelVersion`, **`isStub`** (оценку дала заглушка backend, а не ML-модель) |
| `enrichment?` | Enrichment | Данные ЕГРЮЛ и БКИ на момент проверки; `source` — `stub` или `ml-services` |
| `aiDraft?` | AiDraft | Черновик решения для аналитика: **`source`** — `llm` (нейросеть) или `rules` (правила, не нейросеть), `recommendation`, условия, текст клиенту, `rationale`, `risks`, `verify` |
| `processing?` | `{ message, attempts, nextAttemptAt }` | Автоматический этап задерживается: внешний сервис недоступен, backend повторит сам |
| `decisionTrace?` | string[] | Какие правила сработали в автоматическом решении |

Поля `scoring`…`decisionTrace` заполняет только backend; в mock-режиме их нет. Анкета (`form`), `Attachment`, `Offer`, `HistoryEntry` — как в `types.ts`; `DocumentKey`: `invoice`, `statement`, `reports`, `lease`, `osv`. Причины отказа (`DeclineReason`): выбирает аналитик — `revenue`, `dti`, `history`, `documents`; ставит автоматика — `company_status`, `overdue`, `business_age`, `low_score`.

## Статусы

14 статусов: `draft`, `submitted`, `completeness`, `need_docs`, `enrichment`, `scoring`, `decision`, `manual_review`, `approved`, `counter_offer`, `declined`, `signing`, `issued`, `closed`. Диаграмма переходов — [`../../docs/architecture.md`](../../docs/architecture.md#статусы-заявки).

После `submit` backend **сразу** проходит автоматические этапы (`submitted` → `completeness` → `enrichment` → `scoring` → `decision`) и возвращает заявку уже в итоговом статусе: `manual_review`, `approved`, `counter_offer`, `declined` или `need_docs`. Если внешний сервис недоступен, заявка остаётся на своём этапе с `processing`, а статус обновляется сам — frontend опрашивает её, пока идут автоматические этапы (`isSystemStage`).

## Операции

Команды изменения принимают заголовки:

- `If-Match: <version>` — версия, на которой основано действие (создание черновика — `0`); несовпадение → `409 version_conflict`; без заголовка → `428 precondition_required`;
- `Idempotency-Key: <uuid>` — повтор с тем же ключом возвращает результат первого вызова, дубликата не создаёт.

| Метод и путь | Кто | Назначение |
|---|---|---|
| `POST /auth/login` | все | Вход |
| `GET /products` | вошедший | Каталог продуктов из конфигурации backend |
| `GET /companies/{inn}` | клиент | Поиск компании (ЕГРЮЛ, мок): `CompanyInfo` / `404` |
| `POST /recommend` `{ purposeText }` | клиент | Подбор продукта по цели: `{ productCode, confidence, reason, source }` |
| `GET /client/applications` | клиент | Свои заявки |
| `GET /bank/applications` | банк | Очередь: все заявки, кроме черновиков |
| `GET /applications/{id}` | владелец / банк | Карточка |
| `PUT /applications/{id}/draft` `{ product, form, documents, step, maxStep }` | клиент | Создать или сохранить черновик (только `draft`) |
| `POST /applications/{id}/submit` | клиент | Отправить; backend проверяет заявку и запускает автоматические этапы |
| `POST /applications/{id}/documents` `{ documents }` | клиент | Передать запрошенные документы |
| `POST /applications/{id}/offer-response` `{ response: "accept" \| "decline" }` | клиент | Ответ на условия (до `offer.validUntil`) |
| `POST /applications/{id}/sign` | клиент | Имитация подписания и выдачи: `signing` → `issued` |
| `POST /applications/{id}/decision` | банк | Решение, только из `manual_review` |
| `POST /applications/{id}/ai-draft` | банк | Подготовить черновик решения (ИИ или правила); версию не меняет |
| `POST /applications/{id}/what-if` `{ amount, term }` | клиент / банк | Пересчёт оценки и исхода при другой сумме и сроке; ничего не сохраняет |
| `GET /applications/{id}/advice` | клиент / банк | Рекомендации: доступные суммы по продуктам, что улучшить |
| `POST /files` (multipart, поле `file`) | вошедший | Загрузка: PDF/JPG/PNG до 20 МБ, проверяются формат и содержимое; → `Attachment` |
| `GET /files/{id}/download-url` | владелец / банк | `{ url }` — временная подписанная ссылка |
| `POST /simulator/run`, `POST /simulator/generate` | банк | Симулятор аналитика и потока заявок (демо) |
| `POST /demo/reset` `{ emptyClient }` | вошедший | Сброс демо-данных (если разрешён конфигурацией) |

Решение (`BankDecision`):

```jsonc
{ "kind": "counter_offer", "amount": 3700000, "term": 48, "reason": "dti", "comment": "…≥ 20 символов" }
{ "kind": "request_documents", "documents": ["lease"], "comment": "…≥ 15 символов" }
{ "kind": "approve", "comment": "…≥ 10 символов" }
{ "kind": "decline", "reasons": ["dti"], "comment": "…≥ 20 символов" }
```

Backend проверяет то же, что frontend заранее: сумма предложения меньше запрошенной и не ниже минимума продукта, срок целый и в границах, для запроса — только `lease`/`osv`. Решение из черновика ИИ проходит ту же проверку.

## Ошибки

Тело любой ошибки — `{ "code": string, "message": string, "fields"?: { поле: сообщение } }`; `message` — текст для пользователя на русском, frontend показывает его как есть и **не подменяет** mock-ответом.

| HTTP | `code` | Когда |
|---|---|---|
| 400 | `validation_failed` | Данные не прошли проверку (`fields` — по полям) |
| 401 / 403 | `unauthorized` / `forbidden` | Нет входа / не та роль |
| 404 | `not_found` | Заявки, компании, файла нет (или она чужая) |
| 409 | `version_conflict` / `invalid_status` | Заявку изменили в другой вкладке / действие недопустимо в этом статусе |
| 422 | `offer_expired` | Срок предложения истёк |
| 428 | `precondition_required` | Нет `If-Match` |
| 413 / 415 | `file_rejected` | Файл слишком большой или неподдерживаемый формат |
| 503 | `service_unavailable` | Внешний ML-сервис недоступен (для методов, которым он нужен синхронно) |

## Что backend выполняет сам

Автоматические проверки, ЕГРЮЛ/БКИ и скоринг — на стороне backend (встроенные заглушки или ML-сервисы, в `scoring.isStub` и `enrichment.source` указано, что именно). Подпись и выдача — имитация. Работа сотрудника банка — симулятор (`aiDraft`, `/simulator/*`). Подробности — [`../../docs/architecture.md`](../../docs/architecture.md) и [`../../docs/organizer-answers.md`](../../docs/organizer-answers.md).

## Извлечение финансов из документа

`POST /api/files/{id}/extract-statement`, без тела, с авторизацией клиента. Доступ только владельцу сохранённого файла; банк не запускает эту клиентскую операцию. Возвращает предложения, не изменяет анкету/версию/статус. `source: model`, `model`, `periodFrom`, `periodTo`, `fields: {revenue, expenses, payments}`, `warnings`. Каждое поле: `{value: number | null, evidence: string | null, page: number | null, confidence: number | null}`. Деньги в целых рублях, null не равен 0.

Годовые показатели принимаются только с полным периодом 12 месяцев; найденные суммы требуют источника. Frontend применяет только подтверждённые поля; прочие значения анкеты сохраняются. Ошибки: `extraction_disabled` / `extraction_unavailable` 503, `document_unreadable` 422, чужой/отсутствующий файл 404. При ошибке исходный файл остаётся и ручной сценарий доступен.

Режим backend `DocumentExtraction:Mode=Disabled` по умолчанию. `Http` вызывает один обработчик ML `POST /documents/statement` (multipart `file`, snake_case ответ). Он ещё не реализован ML-командой. Пример: [statement.response.json](../../docs/ml-examples/statement.response.json); схема: [statement.response.schema.json](../../docs/ml-schemas/statement.response.schema.json).
