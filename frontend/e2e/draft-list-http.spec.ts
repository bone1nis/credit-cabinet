import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test } from '@playwright/test'

// B03: «Заполнено шагов» считается по данным, а не по тому, какие шаги открывались.
test('B03: в списке заявок черновик показывает фактически заполненные шаги', async ({ page }) => {
  const draft = { ...responsiveApplication(), maxStep: 5, step: 5, documents: {} }
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/client/applications')) return route.fulfill({ json: [draft] })
    return route.fulfill({ status: 404, json: { message: 'x' } })
  })
  await page.goto('/client')
  // параметры, компания (registry), финансы заполнены; обязательные документы не загружены; пятый шаг посещён
  await expect(page.getByText('Заполнено шагов: 3 из 4')).toBeVisible()
})
