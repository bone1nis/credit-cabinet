# Сторонние компоненты

Список библиотек, моделей, датасетов и сервисов, использованных в проекте, их лицензии и перечень **смоделированных интеграций**. Обновляется при добавлении любой зависимости; ML-команда вносит сюда модели и датасеты.

## Backend (C#)

| Компонент | Лицензия | Для чего |
|---|---|---|
| .NET / ASP.NET Core 10 | MIT | Платформа и веб-фреймворк |
| Microsoft.EntityFrameworkCore.Sqlite | MIT | Хранилище для локального запуска и тестов |
| Npgsql.EntityFrameworkCore.PostgreSQL (Npgsql) | PostgreSQL License | Доступ к PostgreSQL |
| Microsoft.AspNetCore.Authentication.JwtBearer | MIT | Проверка токенов |
| Microsoft.AspNetCore.OpenApi | MIT | Описание API (OpenAPI) |
| Microsoft.Extensions.Diagnostics.HealthChecks.EntityFrameworkCore | MIT | Проверка готовности `/api/health` с доступностью БД |
| xUnit, Microsoft.NET.Test.Sdk, Microsoft.AspNetCore.Mvc.Testing, coverlet | Apache-2.0 / MIT | Тесты |
| Swagger UI 5.x (подключается со `unpkg.com` на странице `/swagger`) | Apache-2.0 | Просмотр API в браузере; нужен интернет у открывающего |

## Frontend

| Компонент | Лицензия |
|---|---|
| React, React DOM | MIT |
| react-router | MIT |
| `@tanstack/react-query` (серверное состояние: кэш, опрос, обновление после команд) | MIT |
| `zustand` (клиентское состояние: сессия доступа) | MIT |
| `@alfalab/core-components-*`, `@alfalab/icons-glyph` ([Core Components](https://github.com/core-ds/core-components)) | MIT |
| Vite, Vitest, ESLint, typescript-eslint, Sass (`sass`, SCSS-модули) | MIT |
| TypeScript, Playwright | Apache-2.0 |
| `@axe-core/playwright`, axe-core (проверка доступности в e2e; только разработка, в сборку не входит) | MPL-2.0 |

Шрифты не поставляются: интерфейс использует системный шрифт (права на фирменные шрифты не подтверждены).

## Инфраструктура

| Компонент | Лицензия |
|---|---|
| PostgreSQL 16 (образ `postgres:16-alpine`) | PostgreSQL License |
| nginx (образ `nginx:1.27-alpine`) | BSD-2-Clause |
| Образы `mcr.microsoft.com/dotnet/sdk` и `aspnet`, `node:22.22.1-alpine` | MIT и лицензии базовых дистрибутивов |
| Docker Compose | Apache-2.0 |

## Модели и датасеты

На момент записи **не используются** обученная скоринговая модель и LLM-ассистент. ML необязателен: приоритет — объяснение диагностики, комментарии и документы — при наличии времени; конкретная модель не выбрана, обязательного обучения нет ([docs/ml-contract.md](docs/ml-contract.md)). Для выбранной модели и каждого использованного датасета указать название, версию, источник, лицензию и способ подготовки файлов. Хранить веса в Git не обязательно.

| Название | Версия | Источник | Лицензия | Назначение |
|---|---|---|---|---|
| _заполняет ML-команда_ | | | | |

## Смоделированные интеграции

Реального доступа к системам банка и внешним реестрам нет (условия кейса), все данные синтетические.

| Интеграция | Как смоделирована | Где |
|---|---|---|
| ЕГРЮЛ / ФНС | Заглушка backend по 7 тестовым компаниям; в режиме `Http` — мок `ml-services` | `Integrations/Stubs`, `ml-services` |
| Бюро кредитных историй (БКИ) | То же | то же |
| Скоринг | Заглушка-формула `stub-rules-v0` (не модель, помечается `isStub`); в режиме `Http` — `ml-scoring` | `StubScoringClient`, `ml-scoring` |
| Работа сотрудника банка | Черновик по C# правилам (LLM не подключена), необязательные симуляторы аналитика и потока заявок | `AiDraftService`, `AnalystSimulator`, `SyntheticApplicants` |
| Распознавание выписки | Подготовлены C# клиент и UI подтверждения; обработчик PDF/LLM ещё не реализован, по умолчанию выключен | DocumentExtraction, frontend, [docs/ml-contract.md](docs/ml-contract.md) |
| Подписание договора, выдача денег | Имитация одним действием | `POST /api/applications/{id}/sign` |
| Email, SMS, мессенджеры, звонки | Не используются (сценарий проходит внутри продукта) | — |


## Инструменты упаковки исходников

`deploy/package_release.py` и его проверки используют установленный Python 3.9+ и только стандартную библиотеку (лицензия Python Software Foundation). Сторонние Python-пакеты не добавлены. На VPS инструкция распаковки использует системный `unzip`, чтобы сохранить права исполняемых скриптов; бинарники Python/unzip в архив не входят. Лицензия системного unzip определяется установленной реализацией ОС.

## Генератор демо-документов (`demo-documents/tools/generate.py`)

Используется только при пересборке синтетических PDF; в сборку приложения не входит.

| Компонент | Лицензия | Для чего |
|---|---|---|
| reportlab | BSD-3-Clause | Создание PDF |
| pypdf | BSD-3-Clause | Проверка текстового слоя |
| matplotlib (только шрифт DejaVu Sans) | PSF-подобная; DejaVu — свободная лицензия Bitstream Vera/Public Domain | Кириллица в PDF; встроено подмножество шрифта |

## Разбор выписки формата обмена 1С

Реализован собственным кодом (`ClientBankStatementParser`) по публичному описанию текстового формата обмена «1CClientBankExchange»; сторонние библиотеки не добавлялись. Кодировки Windows-1251/cp866 подключаются через `System.Text.Encoding.CodePages` из состава .NET (MIT). Демонстрационный файл `demo-documents/statement-1c.txt` — полностью синтетический.

## Миграции БД

`Microsoft.EntityFrameworkCore.Design` (MIT, только на этапе сборки/генерации миграций, не попадает в образ) и глобальный инструмент `dotnet-ef` (MIT) — генерация миграций EF Core.

## Иконка сайта

`frontend/public/favicon.ico` — иконка с публичного сайта alfabank.ru, использована по просьбе команды в демонстрационных целях. Знак принадлежит АО «Альфа-Банк» (товарный знак); права на него не передаются. Для любого использования вне хакатона заменить на собственную иконку или получить согласие правообладателя.
