# Архитектура

Основной продукт: **frontend** (React), **backend** (C# / ASP.NET Core) и PostgreSQL. Frontend работает с одним API для двух ролей — клиент и сотрудник банка — поэтому действия банка сразу видны клиенту и наоборот.

На 21.10.2026 внешнего ML-кода нет. Приоритет MVP — один необязательный обработчик документов для автозаполнения; моки, расчёты и правила остаются в C#. Диаграмма ниже сохраняет прежние HTTP-точки расширения: это не три обязательных или уже работающих сервиса. Для C# → Ollama нужен ещё не реализованный адаптер либо одна обвязка текущего протокола. Актуальный объём — [ml-tasks.md](ml-tasks.md).

```mermaid
flowchart LR
    subgraph Browser
      FE[frontend\nReact + Core DS]
    end
    subgraph Backend[backend · ASP.NET Core]
      API[Minimal API\nJWT, роли, If-Match, Idempotency-Key]
      PIPE[ApplicationPipeline\nполнота → обогащение → скоринг → решение]
      DOM[Domain\nстатусная машина, правила решения,\nрасчёты, валидация]
      JOBS[PipelineWorker\nповтор после сбоя, черновик ИИ,\nсимулятор аналитика]
      API --> PIPE --> DOM
      JOBS --> PIPE
    end
    DB[(PostgreSQL)]
    FS[(Файлы клиентов\nтом /data)]
    subgraph ML[ml · отдельный проект]
      MS[ml-services :8001\nЕГРЮЛ/ФНС, БКИ, подбор продукта]
      MSC[ml-scoring :8002\nоценка риска]
      MA[ml-assistant :8003\nLLM, открытые веса]
    end
    FE -- /api --> API
    API --> DB
    API --> FS
    PIPE -- HTTP, таймаут 2 с --> MS
    PIPE -- HTTP, таймаут 2 с --> MSC
    JOBS -- HTTP, таймаут 30 с --> MA
```

## Слои backend

Зависимости идут только вниз: `Api → Domain`, обратных нет.

| Проект | Содержимое | Правило |
|---|---|---|
| `CreditCabinet.Domain` | Агрегат `LoanApplication`, статусная машина `StatusMachine`, `DecisionEngine`, `LoanMath`, валидация, модели | Чистый C#: без EF, HTTP, часов и сети. Всё, что принимает решения, покрыто юнит-тестами |
| `CreditCabinet.Api` | Эндпоинты, DTO контракта, EF Core, клиенты ML (HTTP и заглушки), пайплайн, фоновые задачи, авторизация | Всё, что ходит наружу или в БД |
| `CreditCabinet.Tests` | Юнит-тесты домена, интеграционные тесты API (SQLite в памяти), контрактные тесты ML | 94 теста |

Ключевые решения:

- **Скоринг ≠ решение.** ML оценивает риск, решение принимают правила (`DecisionEngine`) с порогами из конфигурации `Decision`: стоп-факторы → зона оценки → соразмерность суммы. Пороги можно менять без пересборки.
- **Каталог продуктов в конфигурации** (`LoanProducts`): ставки, лимиты, сроки, документы, цели. Реальные условия вносит аналитик; в коде их нет.
- **Одна заявка — один агрегат.** Любое изменение состояния идёт через его методы, которые проверяют статусную машину и пишут историю (кто, когда, из какого статуса в какой, комментарий). Нельзя перевести заявку «в обход».
- **Оптимистичная блокировка и идемпотентность.** `Version` заявки — токен конкурентности EF, клиент присылает его в `If-Match`; повтор команды с тем же `Idempotency-Key` возвращает результат первого вызова. Двойной клик не создаёт второй заявки или решения.
- **Устойчивость к падению ML.** Сбой этапа не отклоняет заявку: она остаётся на этапе (`processing.message`, `attempts`, `nextAttemptAt`), в историю пишется одна запись, фоновый обработчик повторяет шаг с растущей паузой. В режиме `Http` заглушки при ошибке **не подставляются**.
- **Недоверенные ответы ML и LLM.** Оценка вне 0–100, неизвестный статус или решение LLM, не проходящее ту же проверку, что и решение человека, отклоняются.

## Автоматическая обработка заявки

```mermaid
sequenceDiagram
    actor К as Клиент
    participant А as API
    participant П as Пайплайн
    participant МС as ml-services
    participant СК as ml-scoring
    participant Д as Движок решений
    actor С as Аналитик / симулятор
    participant МА as ml-assistant
    К->>А: POST /submit (If-Match, Idempotency-Key)
    А->>П: Подана → Проверка полноты
    П->>П: Все ли поля и документы на месте
    П->>МС: GET /company, /credit-history
    П->>СК: POST /score
    П->>Д: Decide(оценка, данные, пороги)
    alt стоп-фактор или низкая оценка
        Д-->>К: Отказ с причинами
    else высокая оценка, посильная сумма
        Д-->>К: Одобрено
    else оценка хорошая, нагрузка выше порога
        Д-->>К: Другие условия
    else пограничная зона
        Д-->>С: Ручная проверка
        С->>МА: POST /assistant/review
        МА-->>С: Черновик решения
        С-->>К: Решение после правки человеком
    end
```

Фоновый обработчик (`PipelineWorker`, раз в несколько секунд) делает три вещи: добивает заявки, застрявшие на автоматических этапах; готовит черновик ИИ для заявок в ручной проверке; если включён `Simulator:Enabled` — принимает черновик, когда живой аналитик не успел за `Simulator:DelaySeconds`.

## Симулятор сотрудника банка

Организаторы: «всю работу сотрудника мы делаем симуляцией: клиент заполнил заявку → сначала нейросеть → затем подключается сотрудник и вручную правит». В продукте это три механизма:

| Механизм | Что делает | Где |
|---|---|---|
| **Черновик ИИ** | Для заявки в ручной проверке готовит рекомендацию, условия, текст клиенту, риски и «что проверить». Строит ml-assistant; если он выключен или недоступен — **правила**, и черновик явно помечен `source: "rules"` | `AiDraftService`, `POST /api/applications/{id}/ai-draft` |
| **Симулятор аналитика** | Принимает черновик автоматически, если живой аналитик не принял решение за `DelaySeconds`; сам не перекрывает решение человека | `AnalystSimulator`, фон или `POST /api/simulator/run` |
| **Симулятор потока заявок** | «Клиенты» из тестовых компаний подают заявки, которые проходят настоящий пайплайн; очередь банка наполняется разными исходами | `POST /api/simulator/generate` |

## Статусы заявки

14 статусов, переходы проверяются `StatusMachine`; любой другой переход — ошибка `invalid_status`.

```mermaid
stateDiagram-v2
    direction LR
    state "Черновик" as draft
    state "Подана" as submitted
    state "Проверка полноты" as completeness
    state "Нужны данные" as need_docs
    state "Обогащение" as enrichment
    state "Оценка риска" as scoring
    state "Кредитное решение" as decision
    state "Ручная проверка" as manual_review
    state "Одобрено" as approved
    state "Другие условия" as counter_offer
    state "Отказ" as declined
    state "Подписание" as signing
    state "Выдано" as issued
    state "Закрыта" as closed

    [*] --> draft
    draft --> submitted: клиент отправил
    submitted --> completeness
    completeness --> need_docs: не хватает документов
    need_docs --> completeness: клиент дозагрузил
    completeness --> enrichment
    enrichment --> scoring
    scoring --> decision
    decision --> approved
    decision --> counter_offer
    decision --> manual_review
    decision --> declined
    manual_review --> approved
    manual_review --> counter_offer
    manual_review --> declined
    manual_review --> need_docs: аналитик запросил документы
    need_docs --> manual_review: клиент дозагрузил
    approved --> signing: клиент принял
    counter_offer --> signing: клиент принял
    approved --> closed: клиент отказался
    counter_offer --> closed: клиент отказался
    signing --> issued: имитация
    declined --> [*]
    issued --> [*]
    closed --> [*]
```

Статус `closed` (заявка закрыта после отказа клиента от предложения) в продуктовой сводке отдельно не назван — нужно согласовать с аналитиком.

## Модель данных

```mermaid
erDiagram
    USER ||--o{ APPLICATION : "подаёт (клиент)"
    USER ||--o{ STORED_FILE : загружает
    APPLICATION ||--o{ STATUS_HISTORY : "аудит переходов"
    APPLICATION ||--o{ OPERATION : "идемпотентность команд"
    USER {
        guid Id PK
        string Email UK
        string PasswordHash "PBKDF2-SHA256"
        string Role "client | bank_analyst"
        string DisplayName
        string CompanyInn
    }
    APPLICATION {
        guid Id PK
        int Seq UK
        string Number UK "КЗ-2026-10507"
        guid OwnerUserId FK "null — служебная заявка очереди"
        string Product "working | equipment | express"
        string Status "14 статусов"
        int Version "токен конкурентности, If-Match"
        int Step
        int MaxStep
        datetime CreatedAt
        datetime UpdatedAt
        datetime SubmittedAt
        json Form "анкета и компания"
        json Documents "приложенные документы"
        json Offer "условия банка"
        json Decline "причины отказа"
        json DocumentRequest "запрос документов"
        json Enrichment "ЕГРЮЛ и БКИ на момент проверки"
        json Scoring "оценка, факторы, версия модели"
        json AiDraft "черновик решения"
        json DecisionTrace "какие правила сработали"
        json Processing "ожидание повтора после сбоя ML"
    }
    STATUS_HISTORY {
        long Id PK
        guid ApplicationId FK
        datetime At
        string Actor "Клиент, Система, имя аналитика"
        string From
        string To
        string Text
    }
    STORED_FILE {
        guid Id PK
        guid OwnerUserId FK
        string FileName
        long Size
        string MimeType
        string StoragePath
    }
    OPERATION {
        guid UserId PK
        string Key PK "Idempotency-Key"
        guid ApplicationId
        int ResultVersion
    }
```

Решение по модели: `Product` — позиция конфигурации (`LoanProducts`), `Company` — снимок в анкете и в `Enrichment`, `ScoringResult`, `Decision`, `Offer`, `Document` — значения внутри заявки (JSON-столбцы). Так каждая заявка хранит ровно те данные и ту версию модели, на которых принято решение, а история и связи остаются в таблицах. Схема создаётся при старте (`EnsureCreated`); миграции EF — в планах, если схема начнёт часто меняться.

## Безопасность и доступ

- Вход по тестовым учётным записям (регистрации нет — клиент уже заведён, как сказали организаторы), JWT, пароли — PBKDF2-SHA256, ответ входа не выдаёт, существует ли учётная запись.
- Клиент видит только свои заявки, аналитик — любые, кроме черновиков; чужая заявка выглядит как «не найдена».
- Файлы: расширение, размер (≤ 20 МБ) и сигнатура содержимого проверяются; чужой файл приложить нельзя; скачивание — по подписанной временной ссылке.
- В Production backend не стартует с демонстрационным ключом подписи токенов (`Auth__JwtKey`).
- Демонстрационные возможности (сброс данных, демо-вложения, симулятор) отключаются конфигурацией.

## Конфигурация

Раздел `appsettings.json` / переменные окружения (`Раздел__Ключ`): `Database`, `Auth`, `Integrations` (`Stub` или `Http`, адреса и таймауты ML), `Decision` (пороги), `LoanProducts`, `Pipeline`, `Simulator`, `Storage`, `Demo`, `Cors`. Значения для docker-compose — в [`.env.example`](../.env.example). Неверная конфигурация (пороги не по порядку, некорректный продукт, неизвестная роль пользователя) останавливает запуск с понятной ошибкой, а не приводит к тихому «не работает».

## Что смоделировано, а не реализовано

ЕГРЮЛ/ФНС и БКИ (заглушки backend или моки `ml-services`), скоринг (заглушка `stub-rules-v0` — формула, не модель, помечается `isStub`; настоящая — `ml-scoring`), распознавание выписки (в mock — явно подписанный пример; в HTTP — независимая интеграция DocumentExtraction, обработчик ML ещё не написан), подписание договора и выдача денег (`POST /sign`, имитация), работа сотрудника банка (симулятор). Реальных интеграций, email, SMS и звонков нет — по условиям кейса.

## Документы: независимая дополнительная функция

Frontend → сохранение файла в C# → `POST /api/files/{id}/extract-statement` → один обработчик `POST /documents/statement` → предложения с источниками → проверка/выбор пользователем → обычное сохранение черновика. Новая операция извлечения не меняет анкету или статус, доступна только владельцу файла. `DocumentExtraction` по умолчанию Disabled; при отключении/сбое все поля заполняются вручную. Для этой функции не нужны внешние ЕГРЮЛ/БКИ, скоринг и LLM-черновики решений. Три отсутствующих ML-приложения удалены из compose.
