import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test } from '@playwright/test'
import type { Application } from '../src/entities/application/model/types'

const at = '2026-10-21T00:00:00Z'
const basis = [{ code: 'risk_borderline_zone', delta: 0.02, text: 'Оценка риска в пограничной зоне' }]
const application: Application = {
  ...responsiveApplication(), status: 'counter_offer', submittedAt: at, step: 5, maxStep: 5,
  offer: { amount: 3600000, term: 48, reason: 'dti', comment: 'Меньшая сумма с посильным платежом', validUntil: '2099-01-01T00:00:00Z', rate: 0.21, rateBasis: basis, pricingVersion: 'demo-1' },
  pricing: { baseRate: 0.19, rate: 0.21, adjustments: basis, policyVersion: 'demo-1', complete: true },
}

test('B16: клиент видит итоговую ставку оффера и из чего она сложилась; платёж считается по ней', async ({ page }) => {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.endsWith(`/applications/${application.id}`)) return route.fulfill({ json: application })
    if (path.endsWith('/client/applications')) return route.fulfill({ json: [application] })
    return route.fulfill({ status: 404, json: { message: 'Unexpected: ' + path } })
  })
  await page.goto(`/client/applications/${application.id}`)
  await expect(page.getByText('Ставка 21% годовых')).toBeVisible()
  await expect(page.getByText('Начальная ставка по кредиту 19%')).toBeVisible()
  await expect(page.getByText('Банк оценил риск выше среднего — ставка выше')).toBeVisible()
  await expect(page.getByText('+2%', { exact: true })).toBeVisible()
  // аннуитет 3 600 000 на 48 мес. при 21%: ≈ 111,5 тыс. (при ставке каталога 19% было бы ≈ 107,6 тыс.)
  await expect(page.getByText(/≈\s*11\d\D?\d{3}/).first()).toBeVisible()
})
