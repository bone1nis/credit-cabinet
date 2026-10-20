# Черновик контракта API

> **Предложение для согласования с backend.** Контракт описывает то, что уже использует frontend ([`http-repository.ts`](../src/entities/application/api/http-repository.ts), [`file-repository.ts`](../src/entities/application/api/file-repository.ts)). Названия, пути и поля можно менять — тогда меняется только слой `entities/application/api`. Авторизации в контракте нет: роль (клиент / сотрудник банка) определит backend по сессии, переключатель в демо — не авторизация.

Формат — JSON, UTF-8, даты — ISO 8601 (UTC). Суммы — целые рубли. Базовый адрес задаёт `VITE_API_BASE_URL`.

## Сущности

### Application

| Поле | Тип | Описание |
|---|---|---|
| `id` | string | Идентификатор. Для нового черновика его выдаёт клиент (UUID) |
| `number` | string | Номер для людей, `КЗ-2026-10482`; присваивает backend |
| `ownership` | `client` \| `other` | Только mock; в реальном API не нужно |
| `product` | `working` \| `equipment` \| `express` | Продукт |
| `status` | Status | См. «Статусы» |
| `version` | integer | Растёт на каждое изменение; основа для `If-Match` |
| `form` | ApplicationForm | Анкета |
| `documents` | map `DocumentKey → Attachment` | Приложенные документы |
| `step`, `maxStep` | integer 1–5 | Последний и максимальный шаг черновика |
| `createdAt`, `updatedAt`, `submittedAt?` | datetime | |
| `history` | HistoryEntry[] | История статусов, видна обеим сторонам |
| `offer?` | Offer | Условия банка (`counter_offer` и `approved`) |
| `decline?` | `{ reasons: DeclineReason[], comment }` | Отказ |
| `documentRequest?` | `{ documents: DocumentKey[], comment, requestedAt }` | Запрос документов (`need_docs`) |

`operationIds` — служебное поле mock, в API не нужно.

### ApplicationForm

`amount`, `term` (мес.), `purpose`, `what`, `inn`, `company` (CompanyInfo \| null), `contactName`, `position`, `phone`, `revenue`, `expenses`, `debt`, `payments` (числа или `null`), `fromStatement` (какие показатели подставлены из выписки), `consent` (boolean).

### CompanyInfo

`source` (`registry` \| `manual`), `name`, `inn`, `ogrn?`, `director?`, `registeredAt` (`ДД.ММ.ГГГГ`), `okved`, `address`.

### Attachment

`id`, `name`, `size` (байты), `mimeType`, `uploadedAt`, `origin` (`application` \| `statement-autofill` \| `requested`), `demo?`.

### Offer

`amount`, `term`, `reason` (`revenue` \| `dti` \| `history` \| `null` для одобрения), `comment`, `validUntil` (срок ответа, по умолчанию +7 дней).

### HistoryEntry

`at`, `actor` (строка для показа), `from` (Status \| null), `to` (Status), `text`.

### Справочники

`DocumentKey`: `invoice`, `statement`, `reports`, `lease`, `osv`. `DeclineReason`: `revenue`, `dti`, `history`, `documents`. Продукты, лимиты и ставки сейчас зашиты во frontend (`entities/application/model/catalog.ts`) и демонстрационные; предлагается отдавать их с backend (`GET /products`).

## Статусы

14 статусов из handoff: `draft`, `submitted`, `completeness`, `need_docs`, `enrichment`, `scoring`, `decision`, `manual_review`, `approved`, `counter_offer`, `declined`, `signing`, `issued`, `closed`.

Переходы, которые использует frontend:

```
draft ──submit──▶ submitted ─▶ … ─▶ manual_review
manual_review ──decision:counter_offer──▶ counter_offer
manual_review ──decision:request_documents──▶ need_docs ──documents──▶ manual_review
manual_review ──decision:approve──▶ approved
manual_review ──decision:decline──▶ declined
counter_offer | approved ──offer-response:accept──▶ signing
counter_offer | approved ──offer-response:decline──▶ closed
```

Нужно согласовать: статус `closed` (в продуктовой сводке отдельно не назван); автоматические переходы `decision → approved/declined/counter_offer` и `signing → issued` — на стороне backend (frontend их только показывает).

## Операции

Все операции изменения принимают заголовки:

- `Idempotency-Key: <uuid>` — повтор с тем же ключом возвращает результат первого вызова, дубликата не создаёт;
- `If-Match: <version>` — версия, на которой основано действие (для создания черновика — `0`). Несовпадение → `409`.

| Метод и путь | Кто | Назначение | Тело | Ответ |
|---|---|---|---|---|
| `GET /client/applications` | клиент | Заявки клиента | — | `Application[]` |
| `GET /bank/applications` | банк | Очередь: все заявки кроме `draft` | — | `Application[]` |
| `GET /applications/{id}` | оба | Карточка | — | `Application` / `404` |
| `PUT /applications/{id}/draft` | клиент | Создать или сохранить черновик. Только `draft`. Допустима смена `product` (цель вне нового списка сбрасывается) | `{ product, form, documents, step, maxStep }` | `Application` |
| `POST /applications/{id}/submit` | клиент | Отправить. Проверка полноты на сервере | — | `Application` (`manual_review` или дальше) |
| `POST /applications/{id}/documents` | клиент | Передать запрошенные документы, `need_docs → manual_review` | `{ documents: map DocumentKey → Attachment }` | `Application` |
| `POST /applications/{id}/decision` | банк | Решение, только из `manual_review` | BankDecision | `Application` |
| `POST /applications/{id}/offer-response` | клиент | Ответ на условия, только до `offer.validUntil` | `{ response: "accept" \| "decline" }` | `Application` |
| `POST /files` | оба | Загрузка файла, `multipart/form-data`, поле `file`; PDF/JPG/PNG до 20 МБ | файл | `Attachment` |
| `GET /files/{id}/download-url` | оба | Временная ссылка на скачивание | — | `{ url }` |
| `GET /companies/{inn}` | клиент | Поиск компании (ЕГРЮЛ) | — | `CompanyInfo` / `404` |

### BankDecision

```jsonc
{ "kind": "counter_offer", "amount": 3700000, "term": 48, "reason": "dti", "comment": "…≥ 20 символов" }
{ "kind": "request_documents", "documents": ["lease"], "comment": "…≥ 15 символов" }
{ "kind": "approve", "comment": "…≥ 10 символов" }
{ "kind": "decline", "reasons": ["dti"], "comment": "…≥ 20 символов" }
```

Правила, которые frontend проверяет заранее (backend обязан проверять сам): сумма предложения меньше запрошенной и не ниже минимума продукта; срок целый и в границах продукта; для запроса — только `lease`/`osv`.

## Ошибки

Тело любой ошибки: `{ "code": string, "message": string }`, `message` — текст для пользователя на русском. Frontend показывает его как есть и **не подменяет** mock-ответом.

| HTTP | `code` | Когда |
|---|---|---|
| 400 | `validation_failed` | Данные не прошли проверку (можно добавить `fields: { поле: сообщение }`) |
| 404 | `not_found` | Заявки или компании нет |
| 409 | `version_conflict` | `If-Match` не совпал — заявку изменили |
| 409 | `invalid_status` | Действие недопустимо в текущем статусе |
| 410 / 422 | `offer_expired` | Срок предложения истёк |
| 413 / 415 | `file_rejected` | Файл слишком большой или неподдерживаемый формат |
| 401 / 403 | — | Авторизация вне текущей задачи |

## Что backend должен выполнять сам

Автоматические проверки, ЕГРЮЛ и БКИ, скоринг и правила решения в демо **не выполняются и не имитируются**: после отправки заявка сразу попадает в `manual_review`, а оценка риска в интерфейсе показана как «не рассчитана». Подпись и выдача (`signing → issued`) тоже вне демо.
