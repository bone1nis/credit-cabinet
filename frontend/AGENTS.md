# Frontend

Соблюдать корневой AGENTS.md. React + TypeScript + Vite; pnpm, существующие ESLint и настройки не заменять.

- app: маршруты, запуск и глобальный CSS; pages/cabinet: экраны и их локальное состояние; entities/application: типы, валидация, переходы, repository, mock seed; shared: независимый транспорт, форматирование и UI файлов.
- Между слайсами использовать index.ts с явными экспортами. Не выделять каждую кнопку в feature/widget.
- Core DS импортировать по компонентам. Сначала проверять реальные типы и CSS, затем вносить ограниченные изменения дизайна. Не подключать непроверенный cabinet-overrides целиком.
- Единый applicationRepository для обеих ролей. Только mock-адаптер обращается к localStorage/IndexedDB. HTTP не имеет скрытого fallback. Решения с проверкой версии, статуса и ключом идемпотентности.
- Mock не выполняет скоринг/авторизацию; демо-подсказки явно обозначены. Байты файлов сохранять отдельно от метаданных; не писать base64 в localStorage.
- Команды: `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`. E2E поднимает и останавливает собственный Vite. Требуется Node >=22.12.
- Структура: pages (client-*/bank-*), widgets/app-shell, features (document-upload, company-lookup, offer-response, bank-decision), entities/application, shared. Контракт API — docs/api-draft.md (предложение для backend), env — .env.example.
- Core DS: проверенные переопределения только в src/app/styles/cabinet.css; новые добавлять после проверки в браузере. У Core Textarea нет связи label↔поле — задавать aria-label; FileUploadItem требует дочерних StatusControl/Content/Actions.
- Mock не имитирует скоринг/ЕГРЮЛ/БКИ; оценка риска в банке — «не рассчитана». Порт 5173 может быть занят: dev-сервер для проверок запускать на свободном порту и останавливать за собой.

