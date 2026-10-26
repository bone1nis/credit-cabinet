# Редизайн v6 — сводный статус (снимок на 2026-10-26)

Читай вместе с `docs/REDESIGN_HANDOFF.md` (общий план и контракты), `DESIGN_MIGRATION.md` (таблица), `docs/improvement-progress.md` (подробные записи по зонам). Ничего не закоммичено: всё лежит в рабочем дереве (`git status` — ~65 файлов).

## Как запускать
`export PATH=~/.nvm/versions/node/v22.22.1/bin:$PATH` (в оболочке по умолчанию Node 14), команды из `frontend/`: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`. Playwright использует порт 5189 (strictPort) и общую `test-results`: параллельные прогоны конфликтуют; запускай по одному или с `--output=<своя папка>`.

## Результат проверок на конец этапа 1 (проверено лично)
lint, typecheck, test, build — ок; `pnpm test:e2e` 179/179, axe 0 нарушений.
После работы четырёх параллельных агентов ПОЛНЫЙ прогон не делался. Известно со слов агентов: unit 100/100, typecheck ок, выборочные e2e ок; `pnpm lint` красный на одной ошибке (см. ниже). Первым делом перепроверь: lint, typecheck, test, build, полный e2e.

## Что сделано
1. **Этапы 0–1 (токены, шрифты)** — готово и проверено. Файлы: `app/styles/{index.css,_cabinet-vars.scss,_base.scss,_core-overrides.scss}`, `shared/styles/_tokens.scss`, `THIRD_PARTY_NOTICES.md`, `package.json` (@fontsource-пакеты). Радиусы Core = 0, палитра `--cabinet-*`. Отступления от макета ради WCAG AA: фон главной кнопки `#D42A1E`, вторичный текст `#5F5E5A`, граница полей `#8A8985`.
2. **Агент A (этапы 2, 3, 6, 11 — частично):** хуки `shared/lib/use-reduced-motion.ts`, `use-in-view.ts` (экспорт из `shared/lib/index.ts`); плоская шапка 60px (`AppShell.scss`, `SiteHeader.scss`, `MainNav.scss` с красным `inset 0 -3px 0`), `RouteTransition.scss` (12px/340мс); рамки у Card/Note/skeleton (`Layout.scss`, `LoadingSkeleton.scss`); кнопки Core по v6 в `_core-overrides.scss`; стили `/client`, `/client/new`, формы (`DraftEditor.scss`, `FinanceStep.scss`). Разметка формы и поля не менялись.
3. **Агент B (этапы 7–8):** оформление страницы заявки (`DecisionMap` с поэтапным появлением узлов, `StageTimeline`, `NowNextBlock`, `CandidatesBlock`, `DiagnosisBlock`, `HistoryList`, `RateBreakdown`, `StatusBadge` + новый `StatusBadge.scss`, цветные полосы статусов через `data-status` в `ClientApplicationPage.tsx`, `ClientAcceptedPage`), очередь банка (плоские чипы, красная полоса приоритетной строки, KPI-блок, `QueueOverview`), карточка заявки банка (`ChecksCard`, `BankApplicationPage`, `AiDraftSection`, `ClientResponseBlock`).
4. **Агент лендинга (этапы 4–5) — ОСТАНОВЛЕН пользователем до завершения, отчёта нет; `/demo` (`pages/demo`) практически не начат, лендинг сделан частично.** Видны изменения: `pages/landing/ui/HeroStage/HeroStage.tsx`, `Reveal.{tsx,scss}`, новые `pages/landing/model/{example.ts,frame-loop.ts}`, `entities/demo/model/process.ts`, `entities/demo/index.ts`. `/demo` — по записям не затронут. Проверь свою запись в `docs/improvement-progress.md` и `git diff` по этим файлам.
5. **Агент графиков и гида (этапы 9–10) — ЗАВЕРШЁН** (со слов агента; точечные e2e 72 теста зелёные, axe 0): `shared/ui/charts/model/` (`useChartReveal`, `useCountTo`, rAF с очисткой, на основе `useInView`/`useReducedMotion`); `PaymentScheduleChart` (scaleY со stagger 16мс, подсказка aria-live, выбор столбца по pointer), `LoadBar` (.8s), `RiskGauge` (дуги по очереди, стрелка с overshoot, count-up), `CashflowChart` (stroke-dashoffset 1.2s, курсор и tooltip, `data-testid="cashflow-hit"`), стили `FactorList`, `CashflowScenarios`; `DemoGuide.scss` (карточка 320px, ink-шапка mono, тики 5px) и `DemoDrawer.scss` (460px, scrim) — разметка не менялась. `chart.ts` и `calc.ts` не трогались (новых unit-тестов на расчёты нет).

## Известные проблемы
- `pnpm lint` на последнем отчёте падает на `frontend/src/pages/landing/model/example.ts:28` (no-irregular-whitespace — неразрывный пробел в строке; заменить на обычный или экранировать `\u00a0`). Ошибка в `RiskGauge.tsx:32` (set-state-in-effect) раньше фиксировалась, но агент графиков её, судя по отчёту, устранил — проверь.
- В `StatusBlocks.scss` бывает мусорный бэкап `*.scss-E` от `sed -i` на macOS (удалён, не создавай: используй `sed -i ''` или Edit).
- Макет `.dc.html` по `file://` не загружает данные; нужен HTTP-сервер или открытие в браузере с интернетом (классификатор запретил поднимать локальный сервер одному из агентов — открывай через Chrome-расширение или спроси пользователя).
- Визуальная сверка с макетом в браузере НЕ делалась ни для одного экрана.

## Что осталось (по приоритету)
1. Проверить и довести работу агента лендинга (п. 4), починить lint, прогнать полный набор проверок.
2. Этап 2 (остаток): Modal (`OfferResponse`, `DecisionDialogs`, подпись договора), Tabs, Table, Toast, Plate, чипы фильтров в стиле v6.
3. Этап 6 (остаток): левая навигация шагов формы + прогресс-бар `width .35s` (Core `Steps` горизонтальный сохранён из-за контракта тестов — `[class*='steps__option']`, `motion-http.spec`), сверить чек-лист полей формы.
4. Этап 5: `/demo` (карточки, чипы, route draw ~820мс, «Свободный сценарий» сохранить).
5. Этап 11: состояния loading/empty/error в стиле v6.
6. Этап 12: полный e2e (179+), axe, отсутствие горизонтального скролла 320–1440, `prefers-reduced-motion`, сквозные сценарии A–F в браузере, консоль без ошибок; финальный отчёт (что перенесено точно / адаптировано / проверено / проблемы).
7. Обновить `DESIGN_MIGRATION.md` (строки лендинга, demo, графиков и гида ещё «не начато»/«этап 9»).
