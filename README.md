# Кредитный кабинет

Умный кредитный кабинет предпринимателя — хакатон. Сквозной демо-сценарий: заявка клиента → решение сотрудника банка → ответ клиента.

Сейчас в репозитории только frontend. Backend, БД, ML и авторизация появятся позже; frontend уже подготовлен к подключению отдельного API.

## Структура

```
project/
  frontend/      React + TypeScript + Vite, настоящие Core Components
  .github/       CI (lint, typecheck, тесты, e2e, сборка)
  AGENTS.md      общие правила монорепозитория
```

Исходный дизайн-handoff лежит рядом с репозиторием (`../kreditnyi-kabinet-handoff`) и только для чтения.

## Быстрый старт

Нужны Node ≥ 22.12 и pnpm (единственный пакетный менеджер). Команды выполняются из `frontend`, в корне `package.json` нет.

```bash
cd frontend
nvm use 22
pnpm install
pnpm dev
```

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

Вверху страницы — демонстрационная панель с переключателем ролей «Клиент» / «Сотрудник банка» (это не авторизация). Данные хранятся в браузере, кнопка «Сбросить демо-данные» возвращает исходное состояние. Скоринг, ЕГРЮЛ, БКИ и подпись договора не выполняются и не имитируются.

Пошаговый сценарий, архитектура, mock-режим и подключение backend — в [frontend/README.md](frontend/README.md). Черновой контракт API для согласования с backend — [frontend/docs/api-draft.md](frontend/docs/api-draft.md).

## CI/CD

[`.github/workflows/frontend.yml`](.github/workflows/frontend.yml) проверяет и собирает frontend на каждый push и pull request. Публикация (CD) пока не настроена: нужна целевая площадка.
