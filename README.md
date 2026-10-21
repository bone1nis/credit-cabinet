# Кредитный кабинет

Умный кредитный кабинет предпринимателя — хакатон. Сквозной демо-сценарий: заявка клиента → решение сотрудника банка → ответ клиента.

Тестовый стенд: http://95.163.19.9. Конфигурация VPS, обновление и логи — [deploy/README.md](deploy/README.md).

В репозитории: **frontend** (React, настоящие Core Components) и **backend** (C# / ASP.NET Core, PostgreSQL). Демонстрационные скоринг и моки ЕГРЮЛ/БКИ работают внутри C#. ML-команде подготовлены задание и подключение необязательного автозаполнения из документов; сам обработчик PDF/LLM ещё не реализован. Основной сценарий проходит без него.

### Жизненный цикл кредитной заявки

```mermaid
flowchart TD
    Draft([Черновик]) -->|Отправка в банк| Submitted[Заявка подана]
    
    Submitted --> Completeness[Проверка полноты]
    Completeness -->|Не хватает данных| NeedDocs[Запрос документов]
    NeedDocs -->|Документы загружены| Completeness
    
    Completeness -->|Пройдена| CompanyCheck[Проверка данных компании]
    CompanyCheck -->|ЕГРЮЛ и БКИ| Risk[Оценка риска]
    Risk --> Decision[Кредитное решение]
    
    Decision -->|Одобрено| Approved[Одобрено]
    Decision -->|Отказ| Declined[Отказ]
    Decision -->|Пограничная зона| ManualReview[Ручная проверка]
    
    ManualReview -->|Аналитик одобрил| Approved
    ManualReview -->|Аналитик отказал| Declined
    ManualReview -->|Аналитик изменил условия| CounterOffer[Другие условия]
    
    CounterOffer -->|Клиент принял| Accepted[Условия приняты]
    CounterOffer -->|Клиент отказался| Closed[Закрыта]
    
    Approved -->|Клиент принял| Accepted
    
    Accepted --> Signing[Подписание договора]
    Signing -->|POST /sign| Issued([Выдача])
    
    Declined --> End([Заявка закрыта])
    Closed --> End
```
## Структура

```
project/
  frontend/      React + TypeScript + Vite, Core Components      → frontend/README.md
  backend/       C# / ASP.NET Core, EF Core, PostgreSQL          → backend/README.md
  docs/          архитектура, контракт и задание для ML, сценарии, Postman
  docker-compose.yml  вся система одной командой
  .github/       CI: frontend и backend
  AGENTS.md      общие правила монорепозитория
  THIRD_PARTY_NOTICES.md
```

## Вся система одной командой

Нужен Docker.

```bash
docker compose up --build
```

- Интерфейс: http://localhost:8081 · API: http://localhost:8080 · Swagger: http://localhost:8080/swagger
- Тестовые учётные записи: клиент `client@demo.local` / `client-demo`, сотрудник банка `analyst@demo.local` / `analyst-demo`.
- Настройки (заглушки или ML-сервисы, симулятор сотрудника банка, демо-данные) — переменные окружения, см. [`.env.example`](.env.example).
- Автозаполнение из документов: после реализации одного обработчика ML задайте `DOCUMENT_EXTRACTION_MODE=Http` и `DOCUMENT_EXTRACTION_URL` в `.env`; подробности в [backend README](backend/README.md#подключение-ml). Без него все поля заполняются вручную; дополнительные ML-сервисы не нужны.

## Документация

| Документ | О чём |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Архитектура, статусы, модель данных, симулятор сотрудника банка |
| [docs/ml-tasks.md](docs/ml-tasks.md) | Задача ML-команде: один обработчик автозаполнения из документов, ручной путь без модели |
| [docs/ml-contract.md](docs/ml-contract.md) | Контракт backend ↔ ML, примеры в `docs/ml-examples`, схемы и приёмка в `docs/ml-schemas` |
| [docs/organizer-answers.md](docs/organizer-answers.md) | Ответы организаторов и наши решения |
| [docs/test-scenarios.md](docs/test-scenarios.md) | Тестовые компании и сценарии |
| [docs/postman](docs/postman) | Коллекция запросов к API |
| [backend/README.md](backend/README.md), [frontend/README.md](frontend/README.md) | Запуск, команды, устройство |

Исходный дизайн-handoff лежит рядом с репозиторием (`../kreditnyi-kabinet-handoff`) и только для чтения.

## Frontend отдельно (mock-режим)

Проверенное окружение: **Node.js 22.22.1** и **pnpm 10.12.4**. Node закреплён в `.nvmrc`, pnpm — в `frontend/package.json` (`packageManager`). Команды приложения выполняются из `frontend`, в корне `package.json` нет.

Если используете nvm, из корня репозитория:

```bash
nvm install
nvm use
node -v                         # v22.22.1
cd frontend
corepack enable
corepack pnpm --version         # 10.12.4
pnpm install --frozen-lockfile
pnpm dev
```

Если nvm нет, установите Node.js 22.22.1 своим менеджером версий или установщиком Node.js. Если Corepack недоступен, установите pnpm командой `npm install --global pnpm@10.12.4` (npm здесь нужен только для установки pnpm).

Для production-сборки:

```bash
cd frontend                     # если ещё в корне репозитория
nvm use
pnpm run build
pnpm preview                    # обычно http://localhost:4173
```

Сборка находится в `frontend/dist`. Для frontend не требуется .NET SDK: он нужен только для backend. По умолчанию frontend запускается без backend в mock-режиме; с backend — `VITE_API_MODE=http` (см. [frontend/README.md](frontend/README.md)).

Адрес dev-сервера появится в выводе команды (обычно http://localhost:5173).

## Команды (из `frontend`)

| Команда | Что делает |
|---|---|
| `pnpm dev` | dev-сервер |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | проверка типов |
| `pnpm test` | unit-тесты |
| `pnpm test:e2e` | e2e на Playwright (сам поднимает и гасит сервер) |
| `pnpm build` | production-сборка в `frontend/dist` |

## Демо

Вверху страницы — демонстрационная панель с переключателем ролей «Клиент» / «Сотрудник банка» (в режиме с backend переключатель входит под соответствующей тестовой учётной записью). Скоринг, ЕГРЮЛ и БКИ — заглушки или ML-сервисы, подпись договора и выдача — имитация; в интерфейсе это помечено. В mock-режиме данные хранятся в браузере, кнопка «Сбросить демо-данные» возвращает исходное состояние.

Пошаговый сценарий, архитектура и mock-режим frontend — в [frontend/README.md](frontend/README.md); API — [frontend/docs/api-draft.md](frontend/docs/api-draft.md) и Swagger.

## CI/CD

[`.github/workflows/frontend.yml`](.github/workflows/frontend.yml) и [`.github/workflows/backend.yml`](.github/workflows/backend.yml) проверяют и собирают frontend и backend на каждый push и pull request. Публикация (CD) пока не настроена: нужна целевая площадка.

## Функция с документами

Приоритет ML — автозаполнение финансов из выписки с проверкой источников и подтверждением пользователя. От команды нужен один обработчик PDF/LLM; отдельный скоринг и три ML-сервиса не требуются. C# и frontend уже подготовлены к подключению, код самого обработчика ещё не реализован. Без LLM основной сценарий полностью ручной. Что переслать ML-команде: [короткий бриф со скриншотами](docs/ml-frontend-brief.md), [задача и формат ответа](docs/ml-tasks.md).
