# Как закоммитить (файл только в архиве, в репозиторий не добавлять)

1. Распаковать архив поверх рабочей копии (удалённых файлов нет): `unzip -o alpha-working-tree-2026-10-22.zip -d <папка проекта>`.
2. `git checkout -b feat/cabinet-fixes-b01-b09` — НЕ коммитить сразу в main: push в main запускает deploy.yml и выкатывает на VPS.
3. `git add -A && git status` — проверить, что нет .DS_Store, .env, node_modules.
4. Коммит и push ветки, открыть pull request. CI (backend/frontend) должен быть зелёным: backend 307/307, frontend e2e 39/39.
5. ПЕРЕД слиянием в main: на VPS выполнить `backend/schema/001-add-navigator.sql` (команда в backend/README.md, строка ~137). Без него новый API не стартует с существующей БД.

Что внутри: B01 (400 из-за origin `statement_autofill`), B02 (ошибки полей), B03 (индикаторы шагов), B04 (остаток после расходов), B05 (поиск в очереди), B06 (таблица очереди), B08 (demo-documents), B09 (доступ банка к файлам + список документов клиента), плюс прежняя работа Codex (Navigator, backend). Подробности — docs/improvement-progress.md.

Предложенное сообщение коммита:
fix(cabinet): B01–B09 — 400 на «Финансах», ошибки полей, индикаторы шагов, поиск/таблица очереди, вложения, демо-документы
