# Frontend

Соблюдать корневой AGENTS.md. React + TypeScript + Vite; pnpm, существующие ESLint и настройки не заменять.

- app: маршруты, запуск и глобальный CSS; pages/cabinet: экраны и их локальное состояние; entities/application: типы, валидация, переходы, repository, mock seed; shared: независимый транспорт, форматирование и UI файлов.
- Между слайсами использовать index.ts с явными экспортами. Не выделять каждую кнопку в feature/widget.
- Core DS импортировать по компонентам. Сначала проверять реальные типы и CSS, затем вносить ограниченные изменения дизайна. Не подключать непроверенный cabinet-overrides целиком.
- Единый applicationRepository для обеих ролей. Только mock-адаптер обращается к localStorage/IndexedDB. HTTP не имеет скрытого fallback. Решения с проверкой версии, статуса и ключом идемпотентности.
- Автозаполнение выписки: в HTTP запрашивать `/files/{id}/extract-statement`, показывать источники, период, пропуски и предупреждения, применять только выбранные найденные поля после подтверждения. Сбой/отключение не мешает ручному заполнению и не подменяется demo. Mock-ответ явно подписан. Обработчик извлечения отсутствует; наличие UI не доказывает распознавание. Точки интеграции описаны в `README.md`.
- Offline mock удалён; HTTP-ответы в тестах не являются рабочей интеграцией или моделью. Демо-подсказки явно обозначены. Байты файлов сохранять отдельно от метаданных; не писать base64 в localStorage.
- Команды: `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`. E2E поднимает и останавливает собственный Vite. Проверенное окружение: Node 22.22.1 и pnpm 10.12.4; версии закреплены в .nvmrc и packageManager.
- Слайсы делятся на сегменты FSD: компоненты — в `ui/Name/` (`Name.tsx`, `Name.scss`, `index.ts`) даже если компонент один; `model/`, `api/` — отдельно; в корне слайса только `index.ts`. Не складывать компоненты и общий .scss в корень слайса.
- Структура: pages (client-*/bank-*), widgets/app-shell, features (document-upload, company-lookup, offer-response, bank-decision), entities/application, shared. Контракт API — docs/api-draft.md (реализован backend, `../backend`), env — .env.example. Режим `http`: вход под тестовыми учётными записями — `entities/session`, токен только в памяти (`shared/api/session.ts`).
- Core DS: проверенные переопределения только в src/app/styles/_core-overrides.scss; новые добавлять после проверки в браузере. У Core Textarea нет связи label↔поле — задавать aria-label; FileUploadItem требует дочерних StatusControl/Content/Actions.
- Отсутствующие результаты скоринга/ЕГРЮЛ/БКИ не имитировать; без данных оценка в банке — «не рассчитана». В режиме http показывать честно, что дал backend: `scoring.isStub`, источник `enrichment.source`, `aiDraft.source` («по правилам, не нейросеть»), `processing`. Порт 5173 может быть занят: dev-сервер для проверок запускать на свободном порту и останавливать за собой.

