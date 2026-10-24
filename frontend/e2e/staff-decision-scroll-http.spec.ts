import { expect, test } from '@playwright/test'
import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'

test('сотрудник: после решения страница возвращается наверх и показывает новый статус', async ({ page }) => {
  let application: ReturnType<typeof responsiveApplication> & Record<string, unknown> = {
    ...responsiveApplication(), status: 'manual_review', submittedAt: '2026-10-22T10:00:00Z',
    aiDraft: { source: 'rules', model: '', recommendation: 'approve', amount: null, term: null, offerReason: null, documents: [], declineReasons: [],
      commentForClient: 'Заявка соответствует критериям банка, одобряем на запрошенных условиях.', rationale: ['Правило'], risks: [], verify: [], createdAt: '2026-10-22T10:00:00Z' },
  }
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.endsWith('/decision')) {
      application = { ...application, status: 'approved', version: application.version + 1,
        offer: { amount: application.form.amount, term: application.form.term, reason: null, comment: 'Одобряем', validUntil: '2026-10-30T00:00:00Z' } }
      return route.fulfill({ json: application })
    }
    if (path.endsWith('/bank/applications')) return route.fulfill({ json: [application] })
    return route.fulfill({ json: application })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/bank/applications/${application.id}`)
  // Кнопка решения ниже первого экрана: браузер прокручивает к ней, затем окно закрывается после отправки.
  await page.getByRole('button', { name: 'Использовать черновик' }).click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await page.getByRole('dialog').locator('button', { hasText: 'Одобрить' }).last().click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await expect(page.getByText('Одобрено').first()).toBeVisible()
})
