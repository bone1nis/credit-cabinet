# Редизайн «Альфа.Навигатор» по Claude Design v6 — handoff для нового агента

## СТАТУС (обновлено 2026-10-26)
- Этапы 0 и 1 ВЫПОЛНЕНЫ (план, DESIGN_MIGRATION.md, токены, шрифты, радиусы 0). Начинай с **этапа 2**. Подробности — последняя запись `docs/improvement-progress.md`.
- Окружение: в оболочке по умолчанию Node 14. Перед командами: `export PATH=~/.nvm/versions/node/v22.22.1/bin:$PATH`. Команды из `frontend/`.
- Базовая линия: lint/typecheck/test/build ок, `pnpm test:e2e` 179/179, axe 0 нарушений. Не ухудшать.
- Отступления от макета ради WCAG AA (уже внесены в `_cabinet-vars.scss`): фон главной кнопки `#D42A1E` (не `#EF3124`), вторичный текст `#5F5E5A`, граница полей `#8A8985`. Цвета брать из `--cabinet-*`, не хардкодить.
- Шрифты подключены через `@fontsource` в `app/styles/index.css`; Core `--font-family-system` переопределён.
- Файл макета лежит вне репозитория: `/Users/kristinalomonos/alpha/Альфа.Навигатор дизайн новый/` (на этой же машине).

Этот файл самодостаточен: аудит уже проведён, повторять его целиком не нужно. Начни с чтения `/Users/kristinalomonos/alpha/project/AGENTS.md`, `frontend/AGENTS.md`, `backend/AGENTS.md` (если трогаешь контракты), `CONTEXT.md`.

## Пути
- Репозиторий: `/Users/kristinalomonos/alpha/project` (frontend в `frontend/`, только pnpm, Node 22, из папки `frontend`).
- Макет v6: `/Users/kristinalomonos/alpha/Альфа.Навигатор дизайн новый/Альфа.Навигатор v6 - Итог.dc.html` (275 КБ). Это шаблон `<x-dc>` + логика `class Component extends DCLogic`; рантайм — `support.js` рядом. Шаблон: строки 9–1066 (экраны: home 42–320, demo 321–422, client 424–469, new 471–507, form 508–593, decision 594–789, bank 791–833, detail 834–994, helper 995–1011, drawer 1012–1063, toast 1065). Логика: 1067–1706 (`v5()` 1305–1494 главнее `oldVals()` 1497–1703; часть мёртвая). Анимации/графики: hero `frame()` 1204–1244, `reveal()` 1254, `chartTick` 1280–1291, график платежей `xSched` 1349, нагрузка `xLoad` 1346, gauge 1293/1477, cashflow 1109–1114 и 1354–1370, плоскость решения 1468–1470. Открой макет в браузере (Chrome-расширение) и сравнивай визуально; макет грузит React/Babel с unpkg, нужен интернет.
- Прочие рабочие файлы: `docs/improvement-plan.md`, `docs/improvement-progress.md` (локальные, только дополнять), `DESIGN_MIGRATION.md` (создать в корне репозитория), `THIRD_PARTY_NOTICES.md`.

## Ограничения из AGENTS.md (обязательны)
FSD (импорты вниз, межслайсовые — через public API `index.ts`), настоящие Core DS, доступные лейблы/ошибки/фокус, компоненты не трогают localStorage, HTTP только через предметный API / `shared/api`, ошибки HTTP не заменять mock-ответами, offline mock удалён. Порядок работы: **сначала план в `docs/improvement-plan.md`**, после каждого шага запись в `docs/improvement-progress.md`. Коммиты только по просьбе пользователя. Не писать ML-код. Не объявлять целевые функции реализованными.

## Решения пользователя
- Шрифты v6 (Manrope, Golos Text, IBM Plex Mono) — self-host woff2 (Latin+Cyrillic) в `frontend/public/fonts`, системный стек — fallback, запись в `THIRD_PARTY_NOTICES.md`.
- Core DS остаётся; вид v6 (радиусы 0, рамки, цвета) достигается переопределением токенов в `frontend/src/app/styles/_core-overrides.scss`, `_cabinet-vars.scss`, `shared/styles/_tokens.scss`.

## Контракты тестов (не ломать)
Roles/aria-labels/`data-testid`/`data-*` из аудита: `navigation "Шаги заявки"`, `tab "Клиент"/"Сотрудник банка"`, `application-row[data-attention]`, `product-card`, `queue-cards`, `queue-grid`, `[data-candidate]`, `[data-picked]`, `[data-dim]`, `[data-obstacle]`, `li[data-state=done|todo|failed]`, `skeleton-heading`, `file-input-*`, `[data-doc-slot]`, `net-flow`, keyframes `cabinet-enter` и `client-form__mark-in`, классы `cabinet-status-*`, `.decision-map__*`, `[class*='steps__option']`. Zero axe-нарушений (`a11y-http.spec.ts`), нет горизонтального скролла на 320–1440, на клиентских экранах нет слов «демо/заглушка/синтетические» (кроме шапки и бейджа «Демо» в форме). Полный список — запустить `rg "getBy|locator\(" frontend/e2e` и просмотреть `ux-polish-http.spec.ts`, `a11y-http.spec.ts`, `motion-http.spec.ts`.

## Карта приложения (из аудита)
Маршруты: `/` Landing, `/demo`, `/client` (список), `/client/new` (выбор продукта), `/client/applications/:id/edit?step=1..5`, `/client/applications/:id`, `/client/applications/:id/accepted`, `/bank`, `/bank/applications/:id`. Вне роутов: `DemoGuide`, `DemoDrawer`, `ScrollToTop`. Модалки: принять/отказаться от оффера, подписать договор (`?sign=1`), 4 диалога решения банка (другие условия, запрос документов, одобрить, отказать). Форма: 5 шагов, поля — шаг 1: amount, term, purpose, purchaseCost, ownFunds, what; шаг 2: inn, company (реестр/вручную: companyName, companyOkved, registeredAt, companyAddress), contactName, position, phone; шаг 3: revenue, expenses, debt, payments + автозаполнение из выписки (загрузка, демо-выписка 1С, вставка текста, применить/не применять); шаг 4: документы по продукту; шаг 5: проверка, согласие на БКИ, precheck. Графики: `CashflowChart`, `PaymentScheduleChart`, `RiskGauge`, `LoadBar`, `FactorList` в `shared/ui/charts`, математика в `entities/application/model/calc.ts` и `shared/lib/chart.ts` — менять нельзя.


## Context
Frontend (React 19 + Vite + SCSS, FSD, Core DS) нужно переоформить по утверждённому макету v6
(`../Альфа.Навигатор дизайн новый/Альфа.Навигатор v6 - Итог.dc.html`, 8 экранов, SVG-графики, без dark mode).
Бизнес-логика, поля форм, расчёты, роли, сценарии и тесты сохраняются. Решения пользователя:
- шрифты v6 (Manrope, Golos Text, IBM Plex Mono) подключаем self-host (OFL), системный шрифт — fallback;
- Core DS остаётся, вид v6 достигается переопределением токенов и `_core-overrides.scss`.

Обязательные шаги по AGENTS.md до кода: записать план в `docs/improvement-plan.md` (раздел с датой), после каждого шага дописывать `docs/improvement-progress.md`, вести `DESIGN_MIGRATION.md` (корень репозитория). Шрифты — в `THIRD_PARTY_NOTICES.md`.

## Что в v6 (аудит)
- Экраны: home, demo, client, new, form (5 шагов), decision, bank, detail + drawer «Как проверить», floating helper, toast. Роутера нет — `state.screen`.
- Токены: фон `#F3F1EC`, чернила `#16171B`, красный `#EF3124` (hover `#D42A1E`, текст `#C4200F`), рамки `#E5E2DB/#EEECE6/#C9C6BE`, зелёный `#1E6B44/#1E8A55`, янтарь `#F29A2E`, график: основной долг `#3A3B40`, проценты `#EF3124`. Радиусы 0 (50% только точки), тени мелкие, контейнеры 1320 (лендинг) / 1240 (приложение), header 60px, брейкпоинты 1180/1010/980. Фокус: outline 2px `#EF3124`.
- Анимации (без @keyframes, только transitions/rAF/WAAPI): 3D-hero со scroll-scrub (sticky 240vh, perspective 1800, rAF), pinned story 560vh с SVG-путём, fade+translateY(12px) 340ms при смене экрана, stagger-раскрытие страницы решения (фазы 1–5), draw-маршрута на /demo, hover-эффекты, `reduced` отключает всё.
- Графики (SVG, `vector-effect: non-scaling-stroke`): плоскость решения (перетаскиваемая точка запроса, клавиатура, штриховка зон), график платежей 48 мес (scaleY с stagger 16ms, подсказка-строка, режим «таблица»), полоски долговой нагрузки (width .8s, порог 35%), gauge риска (дуги по 0.55s, стрелка 1.1s с overshoot `cubic-bezier(.3,1.35,.5,1)`, count-up 1s), денежный поток (stroke-dashoffset 1.2s, курсор+tooltip, красная линия разрыва). Запуск по скроллу через `data-chart` + проверку в rAF (мы заменим на IntersectionObserver).

## Конфликты и решения
1. **Квадратность vs Core DS**: переопределить `--border-radius-*` (Core), `--form-control-*`, `--button-*` в `_core-overrides.scss`; радиус 0. Не трогать `[class*='steps__option']`-связки без проверки motion-теста.
2. **Цвета и контраст (axe = 0 нарушений)**: `#6B6A66` на `#F3F1EC` проверить на WCAG AA; мелкий серый (`#9A9893`, `#A9A7A2`) для текста не использовать.
3. **dark mode** в v6 нет — не добавляем; тема только light.
4. **Копирайт/e2e-контракты**: сохранить aria-labels, роли, data-атрибуты, `data-testid`, keyframes `cabinet-enter` и `client-form__mark-in` (motion-http.spec), классы `cabinet-status-*`, `.decision-map__*`. Менять только стили, не разметку, где она завязана на тесты. Нельзя добавлять в клиентские экраны слова «демо/заглушка» (ux-polish-http.spec).
5. **Hero/story 3D** — только лендинг; без IntersectionObserver-дублей: один rAF с очисткой в `useEffect`; при `prefers-reduced-motion` — статичный вариант; на мобильных (<720px) упрощённый, без pinned 560vh.
6. **Данные**: из v6 берём только дизайн/механику; суммы и расчёты — из `entities/application/model/calc.ts` (`annuitySchedule`, `debtLoad`), `scoring`, `CashflowScenarios`. Математику графиков не менять, добавить unit-тесты на неизменность.
7. Шкала «плоскости решения» в v6 использует хардкод (CAP 111150, 21%) — в React строить по `DecisionMap`/`candidates` и `credit-policy`; перетаскивание точки — только если есть соответствующая реальная функция; иначе остаётся текущий `DecisionMap` с новым оформлением (не выдавать декор за рабочее).

## Этапы реализации (по порядку; после каждого — запись в progress и обновление DESIGN_MIGRATION.md)
0. Записать план в `docs/improvement-plan.md`; создать `DESIGN_MIGRATION.md` (таблица: экран → аналог v6 → перенос/адаптация → сохранить → статус).
1. **Токены и шрифты**: `shared/styles/_tokens.scss`, `app/styles/_cabinet-vars.scss`, `_base.scss`, `_core-overrides.scss`; `@font-face` + файлы в `public/fonts` (woff2 Latin+Cyrillic), `THIRD_PARTY_NOTICES.md`; типошкала (clamp h1/h2, mono caps-лейблы); `:focus-visible` красный; `--cabinet-*` переопределить; проверка контрастов.
2. **Общие компоненты** (`shared/ui/*`, `Layout.tsx`, `StatusBadge`, `Plate`, `Modal`, `Tabs`, `Steps`, `Table`, `Toast`, `LoadingSkeleton`, filter chips): новая карточка (рамка 1px, радиус 0), кнопки (primary/secondary/tertiary/text), поля (focus ring `rgba(239,49,36,.14)`), pills, сегмент-контролы, stepper-бар, drawer, toast. Хук `useInView` (IntersectionObserver) и `useReducedMotion` в `shared/lib`.
3. **Шапки и оболочка**: `SiteHeader`, `AppShell`, `DemoBar`, `MainNav` (60px, активная вкладка `inset 0 -3px 0 #EF3124`), fade+translateY экранов в `RouteTransition` (340ms, `cubic-bezier(.2,.7,.2,1)`).
4. **Лендинг** (`pages/landing`): секции v6; `HeroStage` → 3D scroll-scrub (rAF), `CreditPath`/story с SVG-путём и count-up, сравнение с зачёркиванием, swim-lane процесса, диапазоны продуктов, `DotField` сохранить как декор. Reveal через `useInView`.
5. **/demo** (`pages/demo`): карточки компаний, фильтр-чипы ролей, список сценариев A–F, «Свободный сценарий», анимация draw-маршрута (≈820 мс перед переходом, если не reduced).
6. **Клиент**: `ClientApplicationsPage`, `ClientProductPage`, форма (5 шагов, `DraftEditor` + шаги, `SummaryAside`, `FormTools`, `PrecheckBlock`, `DocumentSlot`, автозаполнение из выписки) — только оформление, левая навигация шагов + прогресс-бар `width .35s`; ни одно поле/валидация/зависимость не удаляется. Перед правкой составить в DESIGN_MIGRATION чек-лист полей (30+ полей из аудита) и пройти после.
7. **Страница заявки и решения** (`ClientApplicationPage`, `StatusBlocks`, `OfferResponse`, `ClientAcceptedPage`, `DecisionMap`): stagger-раскрытие (фазы), оформление всех статусов (draft, processing, manual_review, need_docs, counter_offer/approved, signing, issued, closed, declined), модалки принять/отказаться/подписать.
8. **Банк** (`BankQueuePage`, `QueueOverview`, `BankApplicationPage`, `DecisionDialogs`, `AiDraftSection`): таблица очереди (приоритетная строка с красной полосой слева, hover), чипы фильтров, flex-grow распределения, KPI, карточки проверок, диалоги решения.
9. **Графики** (`shared/ui/charts/*`, `shared/lib/chart.ts`):
   - `PaymentScheduleChart`: scaleY-столбцы со stagger 16ms, цвета v6, подсказка-строка (aria-live), переключатель график/таблица; данные — `annuitySchedule`.
   - `LoadBar`: width-transition .8s, маркер порога; значения — `debtLoad`, `maxDebtLoad`.
   - `RiskGauge`: поочерёдное рисование дуг, стрелка с overshoot, count-up; значение — `scoring.score`, тон — `riskLevel`.
   - `CashflowChart`: рисование линии dashoffset, затем область, курсор + tooltip по pointermove (дата, с кредитом/без), линия разрыва; слайдеры `CashflowScenarios` остаются Core `Slider`, оформить под v6.
   - Все — запуск по `useInView`, повторный показ — быстрый, `prefers-reduced-motion` — финальное состояние сразу; очистка rAF/observer.
10. **Гид и drawer** (`DemoGuide`, `DemoDrawer`): стиль helper v6 (ink-заголовок mono, tick-прогресс 5px), docking на узких экранах, сохранение collapsed/open (`demo-run` store, не localStorage в компонентах), не перекрывать контент (`data-demo-guide` padding), drawer 460px справа со scrim.
11. **Остальные состояния**: loading/empty/error, toast, 404-redirect, `Plate` (success/attention/negative), skeleton.
12. **Проверка** (см. ниже), финальный отчёт.

Не добавлять новых анимационных библиотек; всё на CSS transitions, WAAPI, rAF. Не использовать iframe и HTML v6; не копировать демо-данные из макета.

## Критические файлы
- Стили: `frontend/src/app/styles/{index.css,global.scss,_cabinet-vars.scss,_base.scss,_core-overrides.scss,_utilities.scss}`, `frontend/src/shared/styles/_tokens.scss`
- Общее: `shared/ui/layout/Layout.tsx`, `shared/ui/charts/*`, `shared/lib/chart.ts`, `shared/ui/route-transition`, `shared/ui/toast`, `shared/ui/loading-skeleton`
- Страницы/виджеты: `pages/{landing,demo,client-applications,client-product,client-form,client-application,bank-queue,bank-application}`, `widgets/{site-header,app-shell,demo-guide,demo-drawer}`, `entities/application/ui/*`, `features/{bank-decision,offer-response,result-assistant,cashflow-crash-test}`
- Переиспользуемое: `calc.ts` (`annuitySchedule`, `debtLoad`), `chart.ts` (`gaugeArc`, `needleRotation`, `linePath`, `valueDomain`), `use-count-up.ts`, миксины `enter`, `reduced-motion`, `transition` из `_tokens.scss`.

## Риски
- Контраст мелкого серого → axe-нарушения; проверять `a11y-http.spec`.
- Core-классы (`[class*='steps__option']`, `plate__`) хрупки; менять осторожно.
- Горизонтальное переполнение на 320–1440 (есть e2e).
- Объём работы большой: вести DESIGN_MIGRATION.md для возобновления; делать коммиты по этапам только по просьбе пользователя.

## Проверка
`cd frontend`: `pnpm lint`, `pnpm typecheck`, `pnpm test` (21 unit-файл, плюс новые на расчёты графиков), `pnpm build`, `pnpm test:e2e` (28 spec, axe, overflow на 7 ширинах, motion). Браузер (Chrome-расширение): `pnpm dev` + backend (`docker compose up --build` или mock-API через e2e), сравнение с v6 HTML бок о бок; сквозной путь: лендинг → /demo → компания → /client/new → 5 шагов формы → отправка → результат/альтернативы → ответ клиента → /bank → решение → принятие → подписание; ветки A–F, отказ, запрос документов, «ни один не подходит»; консоль без ошибок; мобильный вид (375px) и `prefers-reduced-motion`. То, что не удалось выполнить, явно указать в отчёте.
