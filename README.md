# Кредитный кабинет

Умный кредитный кабинет предпринимателя — хакатон. Сквозной демо-сценарий: заявка клиента → решение сотрудника банка → ответ клиента.

Тестовый стенд: http://95.163.19.9. Конфигурация VPS, обновление и логи — [deploy/README.md](deploy/README.md).

В репозитории: **frontend** (React, настоящие Core Components) и **backend** (C# / ASP.NET Core, PostgreSQL). Демонстрационные скоринг и моки ЕГРЮЛ/БКИ работают внутри C#. ML-команде подготовлены задание и подключение необязательного автозаполнения из документов; сам обработчик PDF/LLM ещё не реализован. Основной сценарий проходит без него.

### Жизненный цикл кредитной заявки

```mermaid
flowchart TD
    Draft([Черновик]) -->|Отправка| Submitted[Заявка подана]

    Submitted --> Completeness[Проверка полноты]
    Completeness <-->|Нет данных| NeedDocs[Запрос документов]
    Completeness -->|Пройдена| CompanyCheck[Проверка ЕГРЮЛ]

    CompanyCheck --> Risk[Оценка риска]
    Risk --> Decision{Кредитное решение}

    Decision -->|Одобрено| Approved[Одобрено]
    Decision -->|Пограничная зона| Manual[Ручная проверка]
    Decision -->|Отказ| Declined[Отказ]

    Manual -->|Одобрил| Approved
    Manual -->|Новые условия| CounterOffer[Другие условия]
    Manual -->|Отказал| Declined

    CounterOffer -->|Клиент принял| Accepted[Условия приняты]
    CounterOffer -->|Клиент отказался| Closed([Закрыта])

    Approved -->|Клиент принял| Accepted

    Accepted --> Signing[Подписание]
    Signing -->|POST /sign| Issued([Кредит выдан])

    Declined --> Closed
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

- [Архитектура](docs/architecture.md) и [путь пользователя](docs/user-journey.md).
- [Frontend](frontend/README.md), [backend](backend/README.md), [API-контракт](frontend/docs/api-draft.md).
- [Контракт необязательной интеграции документов](docs/ml-contract.md).
- [Развёртывание и обновление VPS](deploy/README.md).

Исходный дизайн-handoff лежит рядом с репозиторием (`../kreditnyi-kabinet-handoff`) и только для чтения.

## Frontend отдельно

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

Сборка находится в `frontend/dist`. Для frontend не требуется .NET SDK: он нужен только для backend. Frontend работает только с backend через HTTP, как на VPS (см. [frontend/README.md](frontend/README.md)).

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

Клиент начинает уже в кабинете, регистрации и экрана входа нет. Вверху — демонстрационная панель с переключателем ролей «Клиент» / «Сотрудник банка» (с backend тестовая сессия создаётся автоматически, JWT — внутренняя проверка API). Скоринг, ЕГРЮЛ и БКИ — заглушки или подключённые интеграции; источник подписан. После принятия условий клиент открывает заявку → «Подписать договор» → подтверждает имитацию → «Кредит выдан». Кнопок сброса и заполнения фиктивными документами нет. Путь и назначение ролей — [docs/user-journey.md](docs/user-journey.md).

Пошаговый сценарий, архитектура frontend — в [frontend/README.md](frontend/README.md); API — [frontend/docs/api-draft.md](frontend/docs/api-draft.md) и Swagger.

## CI/CD

[`.github/workflows/frontend.yml`](.github/workflows/frontend.yml) и [`.github/workflows/backend.yml`](.github/workflows/backend.yml) проверяют и собирают frontend и backend на каждый push и pull request. Добавлен [deploy-vps](.github/workflows/deploy.yml): push в main или ручной запуск → проверки frontend/backend → ZIP → SSH на известный VPS → Docker build/up/health. Для выполнения нужны GitHub Actions secrets VPS_SSH_KEY и VPS_KNOWN_HOSTS; пользователь сообщил, что оба секрета добавлены; первый запуск остановился на integration до публикации. Локальный ключ на Mac не становится секретом runner автоматически. Проверка готовности API в Compose исправлена; успешную публикацию нужно подтвердить следующим запуском. Настройка — [deploy/README.md](deploy/README.md#публикация-из-github-actions).

## Функция с документами

Приоритет ML — автозаполнение финансов из выписки с проверкой источников и подтверждением пользователя. От команды нужен один обработчик PDF/LLM; отдельный скоринг и три ML-сервиса не требуются. C# и frontend уже подготовлены к подключению, код самого обработчика ещё не реализован. Без LLM основной сценарий полностью ручной. Технический формат интеграции — [контракт](docs/ml-contract.md).

## Доставка исходников

[Обновление VPS через ZIP](deploy/README.md): исходники с манифестом и контрольными суммами, отдельный каталог выпуска, сборка без Git. Создание из корня: `python3 deploy/package_release.py --output release/credit-cabinet-source.zip`. Локальные планы, переписка и задания ML-команде в архив не включаются.
