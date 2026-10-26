# Миграция дизайна на Claude Design v6

Источник: `../Альфа.Навигатор дизайн новый/Альфа.Навигатор v6 - Итог.dc.html`. План — `docs/improvement-plan.md` (2026-10-26), ход — `docs/improvement-progress.md`.
Решения: шрифты v6 self-host (@fontsource); Core DS + переопределение токенов; dark mode нет.

| Экран / компонент | Аналог в v6 | Перенести напрямую | Адаптировать | Сохранить | Статус |
|---|---|---|---|---|---|
| Токены, шрифты, база | да (все экраны) | палитра, типошкала, фокус | радиусы Core → 0, контраст серых | системный fallback | сделано, lint/typecheck/test/build/e2e 179 ок; визуально не сверено |
| Общие компоненты (кнопки, поля, карточки, pills, табы, модалки, toast, skeleton) | частично | кнопки, поля, pills, чипы, drawer, toast | Core Modal/Steps/Table/Plate/Slider | a11y-обходы, aria | частично (A): карточки/Note/skeleton с рамкой, кнопки, хуки useInView/useReducedMotion; осталось Modal/Tabs/Table/Toast |
| Шапки и оболочка (SiteHeader, AppShell, DemoBar, MainNav) | home/header | 60px, активная вкладка | роль-переключатель | роли, тест. аккаунты | сделано (A): плоская шапка 60px, активная вкладка inset 3px красным, RouteTransition 12px/340мс; e2e выборочно ок |
| Лендинг `/` | 01 Главная | hero 3D, story, сравнение, swim-lane | доп. секции, DotField | CTA на /demo | не начато |
| `/demo` | 02 Демо | карточки, чипы, route draw | свободный сценарий | сценарии A–F, store demo-run | не начато |
| `/client` список | 03 Кабинет | таблица, степпер | пустое/ошибка | data-attention | частично (A): карточки с рамкой, hover, полоса attention |
| `/client/new` | 03a | радио-карточки | подсказка продукта | recommendProduct | частично (A): карточки 1px, hover ink, без скруглений |
| Форма 5 шагов | 03b (сокращена) | навигация шагов, прогресс | все поля, автозаполнение, документы, precheck | все поля и валидация | частично (A): только стили (карточки, рамки); навигация шагов горизонтальная Core Steps сохранена (контракт тестов), левая навигация/прогресс-бар не сделаны |
| Страница заявки (все статусы) | 04 Решение / 06 | раскрытие фазами, графики | draft, processing, need_docs, signing, issued, closed, declined | действия клиента | не начато |
| DecisionMap | плоскость решения | штриховка, кривая | варианты, «ни один не подходит» | data-candidate и пр. | не начато |
| Принять/отказаться/подписать | нет | — | в стиле v6 | модалки, `?sign=1` | не начато |
| `/bank`, `/bank/applications/:id` | 05 / 06 | таблица очереди, KPI, gauge | диалоги решения, AiDraft, история | решения банка | не начато |
| Графики: платежи, нагрузка, gauge, cashflow | да | механика анимаций | реальные данные | calc.ts, chart.ts | ГОТОВО (этап 9): PaymentScheduleChart scaleY+stagger 16мс+aria-live, LoadBar .8s, RiskGauge дуги/стрелка/count-up, CashflowChart dashoffset 1.2s+курсор+tooltip; запуск useChartReveal (shared/ui/charts/model); CashflowScenarios оформлено |
| DemoGuide, DemoDrawer | helper, drawer | вид, тики | persist collapsed | шаги из реальных данных | ГОТОВО (этап 10): гид — карточка 320px справа, ink-шапка mono caps, tick 5px; drawer 460px + scrim; e2e demo-guide/a11y/motion зелёные |
| Loading/empty/error/toast | частично | toast | skeleton, Plate | тексты, role=status | не начато |

## Лог этапов
- Этап 0: план записан, файл создан.
- Этап 1: токены v6, шрифты, радиусы 0 — готово (см. progress).

## Этапы 7–8 (2026-10-26): страница заявки/решения и банк — оформление выполнено
Страница заявки (DecisionMap, StageTimeline, NowNext, статусы), очередь и карточка банка, AiDraft, ClientResponse перекрашены под v6 (радиус 0, mono-лейблы, красная полоса приоритета, чипы фильтров). Статус: оформление готово, визуальная сверка и модалки (OfferResponse, DecisionDialogs) — остались на токенах Core.
- Агент A (этапы 2, 3, 6, 11), 2026-10-26: хуки, шапки, карточки, кнопки, /client, /client/new — стили. Чек-лист полей формы: разметка и поля не менялись (правились только .scss), поэтому все поля шагов 1–5 (amount, term, purpose, purchaseCost, ownFunds, what, inn, company*, contactName, position, phone, revenue, expenses, debt, payments, выписка, документы, consent, precheck) на месте; проверено e2e form-validation/a11y шаги 1–5 не прогонялось целиком.
- Не сделано в зоне A: Modal/Tabs/Table/Toast в стиле v6, левая навигация шагов формы + прогресс-бар, SiteHeader визуально не сверен (landing — зона другого агента).
