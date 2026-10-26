import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test, type Page } from '@playwright/test'
import type { Application } from '../src/entities/application/model/types'

const at = '2026-10-22T10:00:00Z'
const history = (final: Application['status'], text: string, actor: string): Application['history'] => [
  { at, actor: 'Клиент', from: null, to: 'draft', text: 'Создан черновик заявки' },
  { at, actor: 'Клиент', from: 'draft', to: 'submitted', text: 'Заявка отправлена в банк' },
  { at, actor: 'Система (проверка полноты)', from: 'submitted', to: 'completeness', text: 'Обязательные поля и документы на месте' },
  { at, actor: 'Система (оценка риска)', from: 'scoring', to: 'decision', text: 'Оценка риска: 71 из 100, средний риск' },
  { at, actor, from: 'decision', to: final, text },
]
const offer = { amount: 2_200_000, term: 24, reason: 'dti' as const, comment: 'Меньшая сумма.', validUntil: '2026-10-29T00:00:00Z', rate: 20, rateBasis: [], pricingVersion: 'test' }
const app = (status: Application['status'], extra: Partial<Application> = {}): Application => ({
  ...responsiveApplication(), status, submittedAt: at, ownership: 'client', history: history(status, 'Решение по заявке', 'Система (правила решения)'), ...extra,
})

async function open(page: Page, application: Application, path: string) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (p.includes('/applications/' + application.id)) return route.fulfill({ json: application })
    return route.fulfill({ json: [application] })
  })
  await page.goto(path)
}

const noise = /имитац|демонстрац|заглушк|stub-rules|аннуитет|\(демо\)|демо-запись|сервер|синтетическ/i

test('клиент: «(имитация)» из истории backend не показывается, у сотрудника запись как есть', async ({ page }) => {
  const signed = { at, actor: 'Клиент', from: 'signing' as const, to: 'issued' as const, text: 'Договор подписан (имитация), деньги зачислены на счёт (имитация)' }
  const a = app('issued', { offer, history: [...history('signing', 'Клиент принял условия', 'Клиент'), signed] })
  await open(page, a, `/client/applications/${a.id}`)
  await expect(page.locator('main')).toContainText('Договор подписан, деньги зачислены на счёт')
  await expect(page.locator('main')).not.toContainText(noise)
  await page.goto(`/bank/applications/${a.id}`)
  await expect(page.getByText('Договор подписан (имитация)', { exact: false }).first()).toBeVisible()
})

test('выбор продукта: примечание каталога «Условия демонстрационные…» не выводится, одна строка под сеткой', async ({ page }) => {
  await page.route('**/api/products', route => route.fulfill({ json: catalogFixture.map(p => ({ ...p, note: 'Условия демонстрационные: итоговые условия определяет банк.' })) }))
  const a = app('manual_review')
  await open(page, a, '/client/new')
  await expect(page.getByRole('radiogroup', { name: 'Продукт' })).toBeVisible()
  await expect(page.locator('main')).not.toContainText(noise)
  await expect(page.getByText('Ставки для расчёта; итоговые условия — после проверки.')).toBeVisible()
})

test('сотрудник: очередь и карточка без «данные синтетические» и «ставка демонстрационная»', async ({ page }) => {
  const a = app('manual_review')
  await open(page, a, '/bank')
  await expect(page.getByRole('heading', { name: 'Очередь заявок' })).toBeVisible()
  await expect(page.locator('main')).not.toContainText(/синтетическ|демонстрац/i)
})

for (const [name, status, extra] of [
  ['на подписании', 'signing', { offer }],
  ['выдано', 'issued', { offer }],
  ['ручная проверка', 'manual_review', {}],
] as const) {
  test(`клиент: без служебных приписок про демо/имитацию (${name})`, async ({ page }) => {
    const a = app(status, extra)
    await open(page, a, `/client/applications/${a.id}`)
    await expect(page.getByRole('heading', { level: 1 }).or(page.getByText(/Заявка КЗ-/).first())).toBeVisible()
    await expect(page.locator('main')).not.toContainText(noise)
  })
}

test('клиент: после принятия условий нет карты решений', async ({ page }) => {
  const nav = { revision: 'r1', calculatedAt: at, state: 'current' as const, originalRequestStatus: 'blocked' as const, obstacles: [{ code: 'debt_load_limit', category: 'debt_load' as const, confirmation: 'confirmed' as const, fields: [], period: null, message: 'Нагрузка.' }], candidateState: 'not_evaluated' as const, candidates: [] }
  const signing = app('signing', { offer, navigator: nav })
  await open(page, signing, `/client/applications/${signing.id}`)
  await expect(page.getByRole('region', { name: 'Карта решений' })).toHaveCount(0)
  const review = app('manual_review', { navigator: nav })
  await page.unroute(/^http:\/\/localhost:\d+\/api\//)
  await open(page, review, `/client/applications/${review.id}`)
  await expect(page.getByRole('region', { name: 'Карта решений' })).toBeVisible()
})

test('история: у каждого события заголовок и «дата · исполнитель», без цветных плашек; системные этапы клиенту — «Автоматически»', async ({ page }) => {
  const a = app('declined')
  await open(page, a, `/client/applications/${a.id}`)
  // К7: история клиента свёрнута — раскрываем.
  await page.getByText('История изменений', { exact: true }).click()
  const items = page.getByRole('region', { name: 'История заявки' }).getByRole('listitem')
  await expect(items.first()).toContainText('Отказ') // решение правил: заголовок — исход, исполнитель — «Автоматически»
  await expect(items.filter({ hasText: 'Автоматически' }).first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'История заявки' })).not.toContainText(/stub-rules|заглушк|Система \(/)
  // у каждой строки есть и заголовок, и мета-строка
  for (const li of await items.all()) await expect(li.locator('.history__meta')).toHaveCount(1)
})

test('этапы: при отказе оборванный этап — красный с крестиком, следующие «Не будет»', async ({ page }) => {
  const a = app('declined', { decline: { reasons: ['business_age'], comment: 'Решение.' } })
  await open(page, a, `/client/applications/${a.id}`)
  const failed = page.locator('li[data-state="failed"]')
  await expect(failed).toHaveCount(1)
  await expect(failed).toContainText('Кредитное решение')
  await expect(failed).toContainText('Отказ')
  await expect(page.locator('li[data-state="todo"]').first()).toContainText('Не будет')
  await expect(page.locator('li[data-state="done"]')).toHaveCount(4)
})

test('«Параметры заявки»: подпись «Цель» не переносится по буквам', async ({ page }) => {
  const a = app('manual_review')
  await open(page, a, `/client/applications/${a.id}`)
  const dt = page.getByRole('region', { name: 'Параметры заявки' }).locator('dt', { hasText: 'Цель' })
  const height = await dt.evaluate((el) => el.getBoundingClientRect().height)
  expect(height).toBeLessThan(26)
})

test('навигация: «Кредитный кабинет» ведёт на главную роли, смена роли — на очередь/список, а не на ту же заявку', async ({ page }) => {
  const a = app('manual_review')
  await open(page, a, `/client/applications/${a.id}`)
  await page.getByRole('link', { name: /Альфа.Навигатор/ }).click()
  await expect(page).toHaveURL(/\/client$/)
  await page.goto(`/client/applications/${a.id}`)
  await page.getByRole('tab', { name: 'Сотрудник банка' }).click()
  await expect(page).toHaveURL(/\/bank$/)
  await page.getByRole('tab', { name: 'Клиент' }).click()
  await expect(page).toHaveURL(/\/client$/)
})

test('переход на другую страницу открывает её сверху', async ({ page }) => {
  const a = app('manual_review')
  await page.setViewportSize({ width: 1100, height: 500 })
  await open(page, a, `/client/applications/${a.id}`)
  await page.evaluate(() => window.scrollTo(0, 400))
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100)
  await page.getByRole('link', { name: /Альфа.Навигатор/ }).click()
  await expect(page).toHaveURL(/\/client$/)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test('сотрудник: в карточке заявки нет «заглушка/модель stub/демо» — источник данных не вынесен в текст блоков', async ({ page }) => {
  const a = app('manual_review', {
    ownership: 'other',
    scoring: { score: 71, riskLevel: 'medium', probabilityOfDefault: 0.12, factors: [], modelVersion: 'stub-rules-v0', isStub: true, at },
    enrichment: {
      registry: { inn: '7701234567', name: 'ООО «Пекарня Восход»', status: 'active', registeredAt: '2021-03-15', director: 'Соколова А. В.', okved: '10.71', okvedName: 'Хлеб', address: 'г. Москва', fnsRevenue12m: 18000000 },
      creditHistory: { activeLoans: 1, totalDebt: 800000, monthlyPayments: 45000, maxOverdueDays12m: 0, currentOverdueDays: 0 },
      at, source: 'stub',
    },
  })
  await open(page, a, `/bank/applications/${a.id}`)
  await expect(page.getByRole('region', { name: 'Оценка риска' })).toBeVisible()
  await expect(page.locator('main')).not.toContainText(noise)
  await expect(page.getByRole('region', { name: 'Оценка риска' })).toContainText('Средний риск')
})

test('сотрудник: на карточке заявки видны этапы рассмотрения, ожидание решения помечено словом', async ({ page }) => {
  const a = app('manual_review', { ownership: 'other' })
  await open(page, a, `/bank/applications/${a.id}`)
  const stages = page.getByRole('list', { name: 'Этапы рассмотрения заявки' })
  await expect(stages.getByRole('listitem')).toHaveCount(7)
  await expect(stages.getByRole('listitem').nth(4)).toContainText('Нужно решение')
  await expect(stages.getByRole('listitem').nth(0)).toContainText('Пройдено')
  await expect(stages.getByRole('listitem').nth(5)).toContainText('Впереди')
})

test('сотрудник: при отказе этап решения красный, последующие — «Не будет»', async ({ page }) => {
  const a = app('declined', { ownership: 'other' })
  await open(page, a, `/bank/applications/${a.id}`)
  const stages = page.getByRole('list', { name: 'Этапы рассмотрения заявки' })
  await expect(stages.getByRole('listitem').nth(4)).toHaveAttribute('data-state', 'failed')
  await expect(stages.getByRole('listitem').nth(6)).toContainText('Не будет')
})

test('в демо-панели обеих ролей есть пометка о тестовых данных', async ({ page }) => {
  const a = app('manual_review')
  await open(page, a, `/client/applications/${a.id}`)
  await expect(page.getByText('Тестовые данные: компании и заявки синтетические')).toBeVisible()
})

for (const [name, path] of [['клиент', (id: string) => `/client/applications/${id}`], ['сотрудник', (id: string) => `/bank/applications/${id}`]] as const) {
  test(`масштаб 125% (окно ~1230 px): ${name} — без горизонтальной прокрутки`, async ({ page }) => {
    const a = app('manual_review', { ownership: 'other' })
    await page.setViewportSize({ width: 1229, height: 720 })
    await open(page, a, path(a.id))
    await expect(page.locator('main')).toBeVisible()
    await page.waitForTimeout(500)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
  })
}

test('К4: «Предложение принято» → «Подписать договор» сразу открывает окно подписи на карточке', async ({ page }) => {
  const a = app('signing', { offer })
  await open(page, a, `/client/applications/${a.id}/accepted`)
  await expect(page.getByRole('heading', { name: 'Предложение принято' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Перейти к заявке' })).toBeVisible()
  await page.getByRole('link', { name: 'Подписать договор', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(/Кредитный договор № КД-/)
  await expect(dialog).toContainText(/2\D?200\D?000/)
  await expect(page).not.toHaveURL(/sign=1/)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('Б5: на узком экране «Решение по заявке» сразу после показателей, на десктопе — в правой колонке', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  const a = app('manual_review')
  await open(page, a, `/bank/applications/${a.id}`)
  const decision = page.getByRole('region', { name: 'Решение по заявке' })
  const stages = page.getByRole('region', { name: 'Этапы рассмотрения' })
  await expect(decision).toBeVisible()
  expect((await decision.boundingBox())!.y).toBeLessThan((await stages.boundingBox())!.y)
  await page.setViewportSize({ width: 1280, height: 900 })
  // После смены ширины раскладка перестраивается: пока блок пересоздаётся, boundingBox() может быть null — опрос повторяет, а не падает.
  await expect.poll(async () => {
    const [d, st] = await Promise.all([decision.boundingBox(), stages.boundingBox()])
    return d && st ? d.x - st.x : -1
  }).toBeGreaterThan(100)
})
