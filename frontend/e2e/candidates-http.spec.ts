import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test, type Page } from '@playwright/test'
import type { Application, NavigatorCandidate, NavigatorDiagnosis } from '../src/entities/application/model/types'

const at = '2026-10-22T03:00:00Z'
const rows = (n: number, payment: number) => Array.from({ length: n }, (_, i) => ({
  number: i + 1, payment, principal: payment - 1000, interest: 1000, balance: Math.max(0, (n - i - 1) * (payment - 1000)),
}))
const candidate = (kind: NavigatorCandidate['kind'], over: Partial<NavigatorCandidate> = {}): NavigatorCandidate => ({
  candidateId: `r1:${kind}`, kind, amount: 3600000, term: 48, annualRate: 0.21, reviewMode: 'analyst', regularPayment: 111476.5, lastPayment: 111476.9,
  totalRepayment: 5350873.2, interestTotal: 1750873.2, mandatoryCosts: 0, netDisbursement: 3600000,
  coverage: { known: false, reason: 'Не указана стоимость покупки', purchaseCost: null, ownFunds: null, available: null, uncovered: null },
  schedule: rows(3, 111476.5), ...over,
})
const nav = (candidates: NavigatorCandidate[], over: Partial<NavigatorDiagnosis> = {}): NavigatorDiagnosis => ({
  revision: 'r1', calculatedAt: at, state: 'current', originalRequestStatus: 'needs_review', obstacles: [], candidateState: 'complete', candidates, ...over,
})
const app = (navigator: NavigatorDiagnosis): Application => ({
  ...responsiveApplication(), status: 'manual_review', submittedAt: at, ownership: 'client', navigator,
  pricing: { baseRate: 0.19, rate: 0.21, adjustments: [], policyVersion: 'demo-1', complete: true },
})

async function open(page: Page, a: Application, url?: string) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (p.includes('/applications/' + a.id)) return route.fulfill({ json: a })
    return route.fulfill({ json: [a] })
  })
  await page.goto(url ?? `/client/applications/${a.id}`)
}

test('кандидаты: на карте видны оба варианта, детали — платёж, общая выплата, переплата, график; без «лучший вариант»', async ({ page }) => {
  await open(page, app(nav([candidate('lower_amount', { amount: 3100000 }), candidate('longer_term')])))
  const block = page.getByRole('region', { name: 'Карта решений' })
  await expect(block.locator('[data-candidate="lower_amount"]')).toContainText('Меньшая сумма')
  await expect(block.locator('[data-candidate="longer_term"]')).toContainText('Больший срок')
  await expect(block.getByRole('region', { name: 'Детали выбранного варианта' })).toHaveCount(0)
  await block.locator('[data-candidate="longer_term"]').getByRole('button', { name: 'Показать детали' }).click()
  const details = block.getByRole('region', { name: 'Детали выбранного варианта' })
  await expect(details).toContainText(/111\D?476|111\D?477/)
  await expect(details).toContainText('Общая выплата')
  await expect(details).toContainText('Переплата')
  await expect(details).toContainText('21% годовых')
  await expect(details).toContainText('Недостаточно данных для оценки покрытия')
  await expect(details).toContainText(/Сумма меньше запрошенной на 900\D?000/) // сравнение только по сумме и сроку
  await details.getByText(/График платежей/).click()
  await expect(details.getByRole('table').getByRole('row')).toHaveCount(4) // заголовок + 3 строки
  await expect(block.getByText(/лучш/i)).toHaveCount(0)
  await expect(block.getByText(/демонстрационн|не предложение банка/)).toHaveCount(0) // служебных приписок нет
})

test('кандидаты: известное покрытие — процент и непокрытая часть', async ({ page }) => {
  const coverage = { known: true, reason: null, purchaseCost: 5000000, ownFunds: 500000, available: 4100000, uncovered: 900000 }
  await open(page, app(nav([candidate('lower_amount', { coverage })])))
  await page.locator('[data-candidate="lower_amount"]').getByRole('button', { name: 'Показать детали' }).click()
  const details = page.getByRole('region', { name: 'Детали выбранного варианта' })
  await expect(details).toContainText(/не покрыто\s+900\D?000/)
  await expect(details).toContainText('82% стоимости покупки')
})

test('кандидаты: завершённая проверка без допустимых вариантов говорит об этом честно', async ({ page }) => {
  await open(page, app(nav([])))
  await expect(page.getByText(/допустимых вариантов в рамках этого продукта не найдено/i)).toBeVisible()
})

test('кандидаты: неполная проверка — вариантов на карте нет, сказано что уточнить', async ({ page }) => {
  await open(page, app(nav([candidate('longer_term')], { candidateState: 'incomplete' })))
  const block = page.getByRole('region', { name: 'Карта решений' })
  await expect(block.getByText('Варианты появятся после уточнения данных')).toBeVisible()
  await expect(block.locator('[data-candidate]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Выбрать:/ })).toHaveCount(0)
})

test('кандидаты: подтверждённый стоп-фактор — вариантов нет, путей одобрения не показано', async ({ page }) => {
  const stop = { code: 'confirmed_stop', category: 'stop_factor' as const, confirmation: 'confirmed' as const, fields: [], period: null, message: 'Бизнесу меньше 3 месяцев.' }
  await open(page, app(nav([candidate('longer_term')], { originalRequestStatus: 'blocked', obstacles: [stop] })))
  const block = page.getByRole('region', { name: 'Карта решений' })
  await expect(block.getByText('Продолжить по текущим условиям нельзя')).toBeVisible()
  await expect(block.locator('[data-candidate]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Выбрать:|Ни один не подходит/ })).toHaveCount(0)
})

test('кандидаты: запрос проходит проверки — альтернатив нет, формулировка не обещает одобрение', async ({ page }) => {
  await open(page, app(nav([], { originalRequestStatus: 'passes_checks' })))
  const block = page.getByRole('region', { name: 'Карта решений' })
  await expect(block.getByText('Проверки по правилам пройдены')).toBeVisible()
  await expect(block.getByText('Альтернативы не требуются')).toBeVisible()
  await expect(block.getByText(/не предложение банка/)).toBeVisible()
  await expect(block.locator('[data-candidate]')).toHaveCount(0)
})

test('клиент выбирает вариант: в запросе только revision и candidateId, без сумм', async ({ page }) => {
  let a = app(nav([candidate('lower_amount', { amount: 3100000 }), candidate('longer_term')]))
  const bodies: Array<Record<string, unknown>> = []
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (p.endsWith(`/applications/${a.id}/navigator-response`)) {
      const body = route.request().postDataJSON()
      bodies.push(body)
      a = { ...a, version: a.version + 1, navigator: { ...a.navigator!, response: { at, kind: body.kind, candidateId: body.candidateId ?? null, amount: 3600000, term: 48, reason: body.reason ?? null, comment: body.comment ?? null } } }
      // как настоящий backend: ответ команды без navigator, он приходит только в подробном GET
      return route.fulfill({ json: { ...a, navigator: null } })
    }
    if (p.includes('/applications/' + a.id)) return route.fulfill({ json: a })
    return route.fulfill({ json: [a] })
  })
  await page.goto(`/client/applications/${a.id}`)
  await expect(page.getByRole('button', { name: /Выбрать:/ })).toHaveCount(0) // пока вариант не открыт, выбирать нечего
  await page.locator('[data-candidate="longer_term"]').getByRole('button', { name: 'Показать детали' }).click()
  await page.getByRole('button', { name: /Выбрать: 3\D?600\D?000/ }).click()
  await expect.poll(() => bodies.length).toBe(1)
  expect(bodies[0]).toEqual({ revision: 'r1', kind: 'select', candidateId: 'r1:longer_term' })
  const summary = page.getByRole('status').filter({ hasText: 'Вы выбрали вариант' })
  await expect(summary).toContainText('Это не принятие предложения банка')
  await expect(page.getByRole('button', { name: 'Вариант выбран' })).toBeDisabled()

  await page.getByRole('button', { name: 'Ни один не подходит' }).click()
  await page.getByRole('button', { name: 'Отправить ответ' }).click()
  await expect(page.getByText('Выберите причину')).toBeVisible() // без причины ответ не уходит
  expect(bodies).toHaveLength(1)
  await page.getByRole('radio', { name: 'Слишком большой платёж' }).check({ force: true })
  await page.getByLabel('Комментарий').fill('Платёж выше бюджета')
  await page.getByRole('button', { name: 'Отправить ответ' }).click()
  await expect.poll(() => bodies.length).toBe(2)
  expect(bodies[1]).toEqual({ revision: 'r1', kind: 'not_suitable', reason: 'payment_too_high', comment: 'Платёж выше бюджета' })
  await expect(page.getByRole('status').filter({ hasText: 'варианты не подходят' })).toContainText('слишком большой платёж')
})

test('клиент: устаревший результат (409) показывает сообщение сервера', async ({ page }) => {
  const a = app(nav([candidate('longer_term')]))
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (p.endsWith('/navigator-response')) return route.fulfill({ status: 409, json: { code: 'navigator_stale', message: 'Результат проверки изменился. Обновите страницу и выберите снова.' } })
    if (p.includes('/applications/' + a.id)) return route.fulfill({ json: a })
    return route.fulfill({ json: [a] })
  })
  await page.goto(`/client/applications/${a.id}`)
  await page.getByRole('button', { name: 'Показать детали' }).click()
  await page.getByRole('button', { name: /Выбрать:/ }).click()
  await expect(page.getByText('Результат проверки изменился')).toBeVisible()
})

test('сотрудник видит выбор клиента и условия подставляются в диалог «другие условия»', async ({ page }) => {
  const base = app(nav([candidate('longer_term')]))
  const a: Application = {
    ...base, ownership: 'other',
    navigator: { ...base.navigator!, response: { at, kind: 'select', candidateId: 'r1:longer_term', amount: 3600000, term: 48, reason: null, comment: 'Подходит' } },
  }
  await open(page, a, `/bank/applications/${a.id}`)
  await expect(page.getByRole('region', { name: 'Ответ клиента' })).toContainText(/3\D?600\D?000/)
  await expect(page.getByText(/Клиент выбрал/)).toHaveCount(1) // ответ клиента показан один раз: заметным блоком вверху, без повтора ниже
  // текст блока написан для сотрудника, а не для клиента
  const variants = page.getByRole('region', { name: 'Варианты условий' }).or(page.locator('[aria-label="Варианты условий"]'))
  await expect(variants.getByText('Проверенные варианты для решения')).toBeVisible()
  await expect(variants.getByText('Запрошено клиентом')).toBeVisible()
  await expect(variants.getByText(/на ваших данных|Вы запросили/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Другие условия', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Сумма', { exact: true })).toHaveValue(/3\D?600\D?000/)
  await expect(dialog.getByLabel('Срок, мес.', { exact: true })).toHaveValue('48')
})

test('диалог «другие условия»: текст ошибки связан с полем и снимается после исправления', async ({ page }) => {
  const a: Application = { ...app(nav([candidate('longer_term')])), ownership: 'other' }
  await open(page, a, `/bank/applications/${a.id}`)
  await page.getByRole('button', { name: 'Другие условия', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const term = dialog.getByLabel('Срок, мес.', { exact: true })
  await term.fill('')
  await dialog.getByRole('button', { name: 'Отправить клиенту' }).click()
  await expect(term).toHaveAttribute('aria-invalid', 'true')
  const errorId = await term.getAttribute('aria-describedby')
  expect(errorId).toMatch(/field-error-/)
  await expect(dialog.locator('#' + errorId)).not.toHaveText('')
  await term.fill('48')
  await expect(term).not.toHaveAttribute('aria-describedby', /./)
  await expect(term).not.toHaveAttribute('aria-invalid', 'true')
})

test('карта: выбранная ветка подсвечивается, остальные приглушены; одобренная заявка с passes_checks получает карту', async ({ page }) => {
  await open(page, app(nav([candidate('lower_amount', { amount: 3100000 }), candidate('longer_term')])))
  await page.locator('[data-candidate="longer_term"]').getByRole('button', { name: 'Показать детали' }).click()
  await expect(page.locator('[data-candidate="longer_term"]')).toHaveAttribute('data-picked', '')
  await expect(page.locator('[data-candidate="lower_amount"]')).toHaveAttribute('data-dim', '')
  await page.locator('[data-candidate="longer_term"]').getByRole('button', { name: 'Скрыть детали' }).click()
  await expect(page.getByRole('region', { name: 'Детали выбранного варианта' })).toHaveCount(0)
})

test('карта: у одобренной заявки с passes_checks есть карта без альтернатив', async ({ page }) => {
  const a = { ...app(nav([], { originalRequestStatus: 'passes_checks' })), status: 'approved' as const }
  await open(page, a)
  await expect(page.getByRole('region', { name: 'Карта решений' }).getByText('Проверки по правилам пройдены')).toBeVisible()
})

test('карта: в ручной проверке есть варианты, сравнение и действия выбора', async ({ page }) => {
  await open(page, app(nav([candidate('lower_amount', { amount: 3100000 }), candidate('longer_term')])))
  const block = page.getByRole('region', { name: 'Карта решений' })
  await expect(block.locator('[data-candidate]')).toHaveCount(2)
  await expect(page.getByRole('region', { name: 'Сравнение с исходным запросом' })).toBeVisible()
  await expect(block.getByText(/Выбор — запрос рассмотрения/)).toBeVisible()
  await expect(block.getByRole('button', { name: 'Ни один не подходит' })).toBeVisible()
})

const debtLoad = { code: 'debt_load_limit', category: 'debt_load' as const, confirmation: 'confirmed' as const, fields: ['form.revenue'], period: null, message: 'Нагрузка.' }
const bankOffer = { amount: 2_200_000, term: 24, reason: 'dti' as const, comment: 'Меньшая сумма.', validUntil: '2099-10-29T00:00:00Z', rate: 20, rateBasis: [], pricingVersion: 'test' }

for (const [name, extra, heading, locked, next] of [
  ['другие условия банка', { status: 'counter_offer' as const, offer: bankOffer }, 'Банк предлагает другие условия',
    'Банк уже предложил условия — они показаны выше.', 'Ответьте на предложение банка выше.'],
  ['нужны документы', { status: 'need_docs' as const, documentRequest: { documents: ['lease' as const], comment: 'Нужен договор аренды.', requestedAt: at } }, 'Банк запросил документы',
    'Варианты будут доступны после рассмотрения документов.', 'Загрузите запрошенные документы выше'],
  ['отказ', { status: 'declined' as const, decline: { reasons: ['dti' as const], comment: 'Нагрузка выше допустимой.' } }, 'Банк отказал в кредите',
    'По заявке принято решение, выбрать вариант уже нельзя.', 'Решение по заявке принято'],
] as const) {
  test(`карта: ${name} — невыбираемых вариантов и сравнения нет, причины и честный текст остаются`, async ({ page }) => {
    const a = { ...app(nav([candidate('lower_amount', { amount: 3100000 }), candidate('longer_term')], { obstacles: [debtLoad] })), ...extra }
    await open(page, a)
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
    const block = page.getByRole('region', { name: 'Карта решений' })
    await expect(block.getByText('Платёж высок для ваших поступлений')).toBeVisible() // причины остаются
    await expect(block.getByText(locked)).toBeVisible()
    await expect(block.getByText(next)).toBeVisible()
    await expect(block.locator('[data-candidate]')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Сравнение с исходным запросом' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Выбрать:|Показать детали|Ни один не подходит/ })).toHaveCount(0)
    await expect(block.getByText(/Выбор — запрос рассмотрения|Эти варианты проверены/)).toHaveCount(0)
  })
}

for (const width of [390, 768, 1229]) {
  test(`карта: ширина ${width} px — без горизонтальной прокрутки, суммы внутри карточек`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await open(page, app(nav([candidate('lower_amount', { amount: 3100000 }), candidate('longer_term')], { obstacles: [{ code: 'debt_load_limit', category: 'debt_load', confirmation: 'confirmed', fields: ['form.revenue'], period: null, message: 'Нагрузка.' }] })))
    await page.locator('[data-candidate="longer_term"]').getByRole('button', { name: 'Показать детали' }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
    const overflowing = await page.locator('.decision-map__candidate').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).length)
    expect(overflowing).toBe(0)
  })
}

test('карта: при стоп-факторе советы по другим причинам (сумма, срок) не показываются — только по стоп-фактору', async ({ page }) => {
  const stop = { code: 'confirmed_stop', category: 'stop_factor' as const, confirmation: 'confirmed' as const, fields: [], period: null, message: 'Бизнесу меньше 3 месяцев.' }
  const load = { code: 'debt_load_limit', category: 'debt_load' as const, confirmation: 'confirmed' as const, fields: ['form.revenue'], period: null, message: 'Нагрузка.' }
  await open(page, app(nav([], { originalRequestStatus: 'blocked', candidateState: 'not_evaluated', obstacles: [stop, load] })))
  const block = page.getByRole('region', { name: 'Карта решений' })
  await expect(block.locator('[data-obstacle="confirmed_stop"] details')).toHaveCount(1)
  await expect(block.locator('[data-obstacle="debt_load_limit"] details')).toHaveCount(0)
})


test('сравнение: исходный запрос / вариант 1 / вариант 2 — только достоверные значения, без «лучший» и «выгодный»', async ({ page }) => {
  await open(page, app(nav([candidate('lower_amount', { amount: 2900000, term: 36 }), candidate('longer_term', { amount: 4500000, term: 60 })])))
  const table = page.getByRole('region', { name: 'Сравнение с исходным запросом' })
  const headers = table.getByRole('columnheader')
  await expect(headers).toHaveText(['Показатель', 'Исходный запрос', 'Вариант 1 · Меньшая сумма', 'Вариант 2 · Больший срок'])
  const row = (name: string) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })
  // у исходного запроса backend не отдаёт график: переплата и общая выплата — «Не рассчитано», а не цифра
  for (const name of ['Переплата', 'Общая выплата']) {
    await expect(row(name).getByRole('cell').nth(0)).toHaveText('Не рассчитано')
    await expect(row(name).getByRole('cell').nth(1)).not.toHaveText('Не рассчитано')
  }
  // платёж исходного запроса — приблизительный, тем же расчётом, что в блоке предложения (ставка заявки рассчитана полностью)
  await expect(row('Платёж в месяц').getByRole('cell').nth(0)).toContainText('≈')
  await expect(row('Платёж в месяц').getByRole('cell').nth(1)).not.toContainText('≈')
  // ставка исходного запроса известна, потому что ставка заявки рассчитана полностью
  await expect(row('Ставка').getByRole('cell').nth(0)).toContainText('21%')
  // изменения относительно запроса отмечены, без оценки
  await expect(row('Сумма').getByRole('cell').nth(1)).toContainText(/−1\D?600\D?000/)
  await expect(row('Срок').getByRole('cell').nth(2)).toContainText(/\+24\D*мес/)
  await expect(page.getByRole('region', { name: 'Карта решений' }).getByText(/лучш|выгодн|оптимал/i)).toHaveCount(0)
})

test('сравнение: ставка исходного запроса «Не рассчитано», если ставка заявки неполная; максимум два варианта', async ({ page }) => {
  const a = app(nav([candidate('lower_amount', { amount: 2900000, term: 36 }), candidate('longer_term'), candidate('longer_term', { candidateId: 'r1:third' })]))
  await open(page, { ...a, pricing: { baseRate: 0.19, rate: 0.21, adjustments: [], policyVersion: 'demo-1', complete: false } })
  const table = page.getByRole('region', { name: 'Сравнение с исходным запросом' })
  await expect(table.getByRole('columnheader')).toHaveCount(4) // показатель + запрос + не больше двух вариантов
  await expect(table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Ставка' }) }).getByRole('cell').nth(0)).toHaveText('Не рассчитано')
  // без полной ставки заявки платёж исходного запроса не считаем
  await expect(table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Платёж в месяц' }) }).getByRole('cell').nth(0)).toHaveText('Не рассчитано')
})

test('детали раскрываются внутри карточки варианта, а не отдельным блоком ниже; клавиатура работает', async ({ page }) => {
  await open(page, app(nav([candidate('lower_amount', { amount: 2900000, term: 36 }), candidate('longer_term')])))
  const card = page.locator('[data-candidate="longer_term"]')
  const button = card.getByRole('button', { name: 'Показать детали' })
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(card.getByRole('button', { name: 'Скрыть детали' })).toHaveAttribute('aria-expanded', 'true')
  const details = card.getByRole('region', { name: 'Детали выбранного варианта' })
  await expect(details).toBeVisible()
  await expect(details).toContainText('Общая выплата')
  await expect(page.locator('[data-candidate="lower_amount"]').getByRole('region', { name: 'Детали выбранного варианта' })).toHaveCount(0)
  // выбор вариантом — клавиатурой, тот же обработчик
  await page.getByRole('button', { name: /Выбрать:/ }).focus()
  await expect(page.getByRole('button', { name: /Выбрать:/ })).toBeFocused()
})

test('успешные проверки: компактный блок без трёх колонок, не «окончательное одобрение», без вариантов', async ({ page }) => {
  await open(page, app(nav([], { originalRequestStatus: 'passes_checks' })))
  const block = page.getByRole('region', { name: 'Карта решений' })
  await expect(block.getByText('Проверки по правилам пройдены')).toBeVisible()
  await expect(block.getByText(/не окончательное одобрение/)).toBeVisible()
  await expect(block.locator('.decision-map__flow')).toHaveCount(0)
  await expect(block.locator('[data-candidate]')).toHaveCount(0)
  await expect(block.getByRole('region', { name: 'Сравнение с исходным запросом' })).toHaveCount(0)
  expect((await block.boundingBox())!.height).toBeLessThan(220)
})

test('без вариантов (стоп-фактор, недостаточно данных, нет допустимых) сравнения нет', async ({ page }) => {
  await open(page, app(nav([candidate('longer_term')], { candidateState: 'incomplete' })))
  await expect(page.getByRole('region', { name: 'Сравнение с исходным запросом' })).toHaveCount(0)
})

test('телефон 390: сравнение прокручивается внутри себя, страница — нет', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await open(page, app(nav([candidate('lower_amount', { amount: 2900000, term: 36 }), candidate('longer_term')])))
  await page.locator('[data-candidate="longer_term"]').getByRole('button', { name: 'Показать детали' }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
  const box = await page.locator('[data-candidate="longer_term"]').getByRole('region', { name: 'Детали выбранного варианта' }).boundingBox()
  expect(box!.x + box!.width).toBeLessThanOrEqual(390)
})

test('К5: нажатие по строке варианта раскрывает детали, как «Показать детали»', async ({ page }) => {
  await open(page, app(nav([candidate('lower_amount', { amount: 2900000, term: 36 }), candidate('longer_term')])))
  const card = page.locator('[data-candidate="longer_term"]')
  await card.locator('.decision-map__candHead').click()
  await expect(card.getByRole('region', { name: 'Детали выбранного варианта' })).toBeVisible()
  await expect(card.getByRole('button', { name: 'Скрыть детали' })).toHaveAttribute('aria-expanded', 'true')
  await card.locator('.decision-map__candHead').click()
  await expect(card.getByRole('region', { name: 'Детали выбранного варианта' })).toHaveCount(0)
})

test('К5: на телефоне сравнение свёрнуто в «Сравнить с запросом», на десктопе — открыто', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await open(page, app(nav([candidate('lower_amount', { amount: 2900000, term: 36 }), candidate('longer_term')])))
  const compare = page.getByRole('region', { name: 'Сравнение с исходным запросом' })
  await expect(compare).toBeHidden()
  await page.getByText('Сравнить с запросом', { exact: true }).click()
  await expect(compare).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(page.getByText('Сравнить с запросом', { exact: true })).toHaveCount(0)
  await expect(compare).toBeVisible()
})
