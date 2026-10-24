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

Основной кредитный процесс не использует обученную скоринговую модель. В `ml/assistant` добавлен локальный LLM-помощник: он маршрутизирует вопросы, окончательный ответ строится из разрешённых фактов. Подключён к сайту через отдельный авторизованный `Features/Chat`; основной процесс работает при его сбое или отключении. Обязательного обучения нет ([docs/ml-contract.md](docs/ml-contract.md)). Веса и runtime не хранятся в Git. Внешний OpenAI-совместимый провайдер можно подключить своими переменными (`CHAT_LLM_ALLOW_REMOTE=true`, [ml/assistant/README.md](ml/assistant/README.md#свой-провайдер-модели)); он не входит в поставку, не используется по умолчанию, и условия его использования определяет владелец ключа.

| Название | Версия | Источник | Лицензия | Назначение |
|---|---|---|---|---|
| Qwen2.5-1.5B-Instruct-GGUF, Q4_K_M | revision `91cad51170dc346986eccefdc2dd33a9da36ead9` | [Qwen](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) | Apache-2.0 | Локальная маршрутизация вопросов ML-помощника; без дообучения |
| llama.cpp portable CPU | b11827 | [ggml-org](https://github.com/ggml-org/llama.cpp/releases/tag/b11827) | MIT | Проверочный runtime: оценка и замеры разработчика с закреплённым GGUF (байт-в-байт) |
| Ollama | версия не закреплена, устанавливается отдельно | [ollama/ollama](https://github.com/ollama/ollama) | MIT | Runtime по умолчанию в Compose (`CHAT_LLM_URL=http://host.docker.internal:11434/v1`, тег `qwen2.5:1.5b`); тег не обязательно совпадает с закреплённым GGUF; в Git и архив не входит |
| Assistant evaluation fixtures | synthetic-development-v1 | `ml/assistant/docs/build_examples.py`, `evaluation/cases.json` | Собственный код/синтетические данные проекта | Ручные вопросы и фиктивные публичные результаты; не банковская выборка и не доказательство качества на реальных клиентах |

## Смоделированные интеграции

Реального доступа к системам банка и внешним реестрам нет (условия кейса), все данные синтетические.

| Интеграция | Как смоделирована | Где |
|---|---|---|
| ЕГРЮЛ / ФНС | Заглушка backend по 7 тестовым компаниям; в режиме `Http` — мок `ml-services` | `Integrations/Stubs`, `ml-services` |
| Бюро кредитных историй (БКИ) | То же | то же |
| Скоринг | Заглушка-формула `stub-rules-v0` (не модель, помечается `isStub`); в режиме `Http` — `ml-scoring` | `StubScoringClient`, `ml-scoring` |
| Работа сотрудника банка | Черновик по C# правилам (LLM не подключена), необязательные симуляторы аналитика и потока заявок | `AiDraftService`, `AnalystSimulator`, `SyntheticApplicants` |
| Распознавание выписки | Выписка 1С (.txt) разбирается встроенным C#-парсером без ML; для PDF и фото подготовлены C# клиент и UI подтверждения, обработчик PDF/LLM ещё не реализован, по умолчанию выключен | DocumentExtraction, frontend, [docs/ml-contract.md](docs/ml-contract.md) |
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

## Cashflow: статистический краш-тест

- CPython 3.12.14 и стандартная библиотека: Python Software Foundation License, https://www.python.org/psf/license/.
- Контейнер `python:3.12.14-slim` (Docker Official Image); Debian-компоненты под собственными лицензиями, см. /usr/share/doc/*/copyright внутри образа. Базовый образ закреплён по patch-версии, digest не закреплён.
- Дополнительных Python/JS/NuGet-библиотек, облачных моделей, датасетов или API не добавлено. React-часть использует существующие Core Components/React Query.
- Данные `ml/cashflow/data/demo.json` генерируются локально, seed=42; все контрагенты/операции синтетические, исходы дефолта не создаются. Нет обученных весов или настоящего кредитного скоринга.
- Моделируются только операционные потоки, аннуитет без комиссий, немедленная трата выдачи на цель и платежи в конце месяца; это не интеграция с системами Альфа-Банка, ЕГРЮЛ или БКИ.
