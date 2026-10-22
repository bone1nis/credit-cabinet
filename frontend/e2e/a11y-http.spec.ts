import AxeBuilder from '@axe-core/playwright'
import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test, type Page } from '@playwright/test'
import type { Application, NavigatorCandidate, NavigatorDiagnosis } from '../src/entities/application/model/types'

const at = '2026-10-22T03:00:00Z'
const rows = Array.from({ length: 4 }, (_, i) => ({ number: i + 1, payment: 111476.5, principal: 100000, interest: 11476.5, balance: (3 - i) * 100000 }))
const candidate = (kind: NavigatorCandidate['kind']): NavigatorCandidate => ({
  candidateId: `r1:${kind}`, kind, amount: 3600000, term: 48, annualRate: 0.21, reviewMode: 'analyst', regularPayment: 111476.5, lastPayment: 111476.9,
  totalRepayment: 5350873.2, interestTotal: 1750873.2, mandatoryCosts: 0, netDisbursement: 3600000,
  coverage: { known: false, reason: 'Не указана стоимость покупки', purchaseCost: null, ownFunds: null, available: null, uncovered: null }, schedule: rows,
})
const navigator: NavigatorDiagnosis = {
  revision: 'r1', calculatedAt: at, state: 'current', originalRequestStatus: 'needs_review', candidateState: 'complete',
  obstacles: [{ code: 'debt_load_limit', category: 'debt_load', confirmation: 'confirmed', fields: ['form.revenue'], period: null, message: 'Проверка долговой нагрузки не подтверждает запрошенные условия.' }],
  candidates: [candidate('lower_amount'), candidate('longer_term')],
}
const base = responsiveApplication()
const submitted: Application = { ...base, status: 'manual_review', submittedAt: at, navigator, pricing: { baseRate: 0.19, rate: 0.21, adjustments: [], policyVersion: 'demo-1', complete: true } }

async function mock(page: Page, served: Application = submitted) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (p.endsWith('/what-if')) return route.fulfill({ status: 503, json: { message: 'нет' } })
    if (p.endsWith('/bank/applications')) return route.fulfill({ json: [{ ...submitted, ownership: 'other' }] })
    if (p.endsWith('/client/applications')) return route.fulfill({ json: [{ ...base, id: '2d6a1a64-5f54-4a0e-8d2b-5b7f2c9a0001', number: 'КЗ-2026-10001' }, submitted] })
    if (p.includes('/applications/' + base.id)) return route.fulfill({ json: served })
    return route.fulfill({ status: 404, json: { message: 'x' } })
  })
}

const screens: Array<[string, string]> = [
  ['список заявок', '/client'],
  ['выбор продукта', '/client/new'],
  ['заявка клиента с диагностикой и вариантами', `/client/applications/${base.id}`],
  ['очередь банка', '/bank'],
  ['карточка сотрудника', `/bank/applications/${base.id}`],
]

for (const [name, url] of screens) {
  test(`доступность (WCAG 2 A/AA): ${name}`, async ({ page }) => {
    await mock(page)
    await page.goto(url)
    await page.waitForTimeout(700)
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    const report = result.violations.map(v => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`)
    expect(report, report.join('\n')).toEqual([])
  })
}

for (const step of [1, 2, 3, 4, 5]) {
  test(`доступность (WCAG 2 A/AA): шаг ${step} заявки`, async ({ page }) => {
    await mock(page, { ...base, step, maxStep: 5 })
    await page.goto(`/client/applications/${base.id}/edit?step=${step}`)
    await page.waitForTimeout(700)
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    const report = result.violations.map(v => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`)
    expect(report, report.join('\n')).toEqual([])
  })
}

test('мобильная версия: у заявки с диагностикой и вариантами нет горизонтальной прокрутки', async ({ page }) => {
  await mock(page)
  await page.setViewportSize({ width: 390, height: 900 })
  await page.goto(`/client/applications/${base.id}`)
  await expect(page.getByRole('region', { name: 'Карта решений' })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})

test('доступность (WCAG 2 A/AA): карта с раскрытыми деталями варианта и таблицей сравнения', async ({ page }) => {
  await mock(page)
  await page.goto(`/client/applications/${base.id}`)
  await page.locator('[data-candidate="longer_term"]').getByRole('button', { name: 'Показать детали' }).click()
  await expect(page.getByRole('region', { name: 'Сравнение с исходным запросом' })).toBeVisible()
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  const report = result.violations.map(v => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`)
  expect(report, report.join('\n')).toEqual([])
})

test('клавиатура: таблица сравнения доступна для прокрутки с клавиатуры, кнопки вариантов — по Tab', async ({ page }) => {
  await mock(page)
  await page.goto(`/client/applications/${base.id}`)
  const compare = page.getByRole('region', { name: 'Сравнение с исходным запросом' })
  await compare.focus()
  await expect(compare).toBeFocused()
  // порядок по Tab: кнопки вариантов, затем таблица сравнения
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('[data-candidate]').last().getByRole('button', { name: 'Показать детали' })).toBeFocused()
})
