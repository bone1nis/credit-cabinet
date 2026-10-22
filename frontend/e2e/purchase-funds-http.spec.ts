import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test } from '@playwright/test'

test('стоимость покупки и собственные средства необязательны, сохраняются и неизвестное остаётся null', async ({ page }) => {
  const base = responsiveApplication()
  let app = { ...base, step: 1, maxStep: 1 }
  const saves: Array<{ form: Record<string, unknown> }> = []
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.endsWith('/what-if')) return route.fulfill({ status: 503, json: { message: 'нет' } })
    if (path.endsWith(`/applications/${base.id}/draft`)) {
      const body = route.request().postDataJSON()
      saves.push(body)
      app = { ...app, ...body, version: app.version + 1 }
      return route.fulfill({ json: app })
    }
    if (path.includes('/applications/' + base.id)) return route.fulfill({ json: app })
    return route.fulfill({ json: [app] })
  })
  await page.goto(`/client/applications/${base.id}/edit?step=1`)
  // без этих полей шаг проходит: они необязательны
  await page.getByRole('button', { name: 'Сохранить черновик' }).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].form.purchaseCost ?? null).toBeNull()
  await page.getByLabel('Стоимость покупки (необязательно)').fill('5000000')
  await page.getByLabel('Свои средства на эту покупку (необязательно)').fill('500000')
  await page.getByRole('button', { name: 'Сохранить черновик' }).click()
  await expect.poll(() => saves.length).toBe(2)
  expect(saves[1].form.purchaseCost).toBe(5000000)
  expect(saves[1].form.ownFunds).toBe(500000)
  await page.getByLabel('Стоимость покупки (необязательно)').clear()
  await page.getByRole('button', { name: 'Сохранить черновик' }).click()
  await expect.poll(() => saves.length).toBe(3)
  expect(saves[2].form.purchaseCost).toBeNull() // очищенное поле — неизвестно, а не 0
})
