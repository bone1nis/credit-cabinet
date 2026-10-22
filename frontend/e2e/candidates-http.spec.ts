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

test('кандидаты: платёж, общая выплата, переплата, график; без «лучший вариант»', async ({ page }) => {
  await open(page, app(nav([candidate('lower_amount', { amount: 3100000 }), candidate('longer_term')])))
  const block = page.getByRole('region', { name: 'Варианты условий' })
  await expect(block.getByText('Меньшая сумма')).toBeVisible()
  await expect(block.getByText('Больший срок')).toBeVisible()
  const longer = block.locator('[data-candidate="longer_term"]')
  await expect(longer).toContainText(/111\D?476|111\D?477/)
  await expect(longer).toContainText('Общая выплата')
  await expect(longer).toContainText('Переплата')
  await expect(longer).toContainText('21% годовых')
  await expect(longer).toContainText('Недостаточно данных для оценки покрытия')
  await longer.getByText(/График платежей/).click()
  await expect(longer.getByRole('table').getByRole('row')).toHaveCount(4) // заголовок + 3 строки
  await expect(block.getByText(/лучш/i)).toHaveCount(0)
  await expect(block.getByText(/демонстрационн|не предложение банка/)).toHaveCount(0) // служебных приписок нет
})

test('кандидаты: известное покрытие и непокрытая часть', async ({ page }) => {
  const coverage = { known: true, reason: null, purchaseCost: 5000000, ownFunds: 500000, available: 4100000, uncovered: 900000 }
  await open(page, app(nav([candidate('lower_amount', { coverage })])))
  await expect(page.locator('[data-candidate="lower_amount"]')).toContainText(/не покрыто\s+900\D?000/)
})

test('кандидаты: завершённая проверка без допустимых вариантов говорит об этом честно', async ({ page }) => {
  await open(page, app(nav([])))
  await expect(page.getByText(/допустимых вариантов в рамках этого продукта не найдено/)).toBeVisible()
})

test('кандидаты: неполная или устаревшая проверка вариантов не показывается', async ({ page }) => {
  await open(page, app(nav([candidate('longer_term')], { candidateState: 'incomplete' })))
  await expect(page.getByRole('region', { name: 'Варианты условий' })).toHaveCount(0)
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
  await expect(page.getByRole('status').filter({ hasText: 'Клиент выбрал вариант' })).toContainText(/3\D?600\D?000/)
  // текст блока написан для сотрудника, а не для клиента
  const variants = page.getByRole('region', { name: 'Варианты условий' }).or(page.locator('[aria-label="Варианты условий"]'))
  await expect(variants.getByText('Проверенные варианты для решения')).toBeVisible()
  await expect(variants.getByText('Запрошено клиентом')).toBeVisible()
  await expect(variants.getByText(/на ваших данных|Вы запросили/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Предложить другие условия' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Сумма', { exact: true })).toHaveValue(/3\D?600\D?000/)
  await expect(dialog.getByLabel('Срок, мес.', { exact: true })).toHaveValue('48')
})

test('диалог «другие условия»: текст ошибки связан с полем и снимается после исправления', async ({ page }) => {
  const a: Application = { ...app(nav([candidate('longer_term')])), ownership: 'other' }
  await open(page, a, `/bank/applications/${a.id}`)
  await page.getByRole('button', { name: 'Предложить другие условия' }).click()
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
