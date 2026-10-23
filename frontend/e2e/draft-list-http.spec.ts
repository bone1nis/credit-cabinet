import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test } from '@playwright/test'

// B03/Г1: «Осталось» считается по данным, а не по тому, какие шаги открывались; проверка (шаг 5 из 5) остаётся всегда.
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
  await expect(page.getByText('Осталось: документы, проверка')).toBeVisible()
  // Г2: черновик сохранён не сегодня — с датой.
  await expect(page.getByText(/черновик сохранён \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/)).toBeVisible()
})
