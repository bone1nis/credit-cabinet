import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test } from '@playwright/test'

const company = { source: 'registry', name: 'ООО «Найденная»', inn: '7701234567', ogrn: '1', director: 'Иванов И. И.', registeredAt: '15.03.2021', okved: '10.71', address: 'г. Москва' }

test('поиск по ИНН: поздний ответ по прежнему ИНН не подставляется после его изменения', async ({ page }) => {
  const base = responsiveApplication()
  const app = { ...base, step: 2, maxStep: 2, form: { ...base.form, company: null, inn: '', contactName: '', position: '', phone: '' } }
  let release!: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.includes('/companies/')) { await delayed; return route.fulfill({ json: company }) }
    if (path.includes('/applications/' + app.id)) return route.fulfill({ json: app })
    return route.fulfill({ json: [app] })
  })
  await page.goto(`/client/applications/${app.id}/edit?step=2`)
  const inn = page.getByLabel('ИНН организации или ИП', { exact: true })
  await inn.fill('7701234567')
  await page.getByRole('button', { name: /Найти/ }).click()
  await expect(page.getByText(/Ищем|Поиск/).first()).toBeVisible()
  await inn.fill('770123456') // ИНН изменён, пока ответ в пути
  release()
  await page.waitForTimeout(500)
  await expect(page.getByText('ООО «Найденная»')).toHaveCount(0)
})

test('поиск по ИНН: найденная компания подставляется', async ({ page }) => {
  const base = responsiveApplication()
  const app = { ...base, step: 2, maxStep: 2, form: { ...base.form, company: null, inn: '', contactName: '', position: '', phone: '' } }
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.includes('/companies/')) return route.fulfill({ json: company })
    if (path.includes('/applications/' + app.id)) return route.fulfill({ json: app })
    return route.fulfill({ json: [app] })
  })
  await page.goto(`/client/applications/${app.id}/edit?step=2`)
  await page.getByLabel('ИНН организации или ИП', { exact: true }).fill('7701234567')
  await page.getByRole('button', { name: /Найти/ }).click()
  await expect(page.getByText('ООО «Найденная»').first()).toBeVisible()
})
