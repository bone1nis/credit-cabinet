import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test } from '@playwright/test'

test('B03: удалённое обязательное поле на шаге «Компания» — шаг с ошибкой, не «заполнен»', async ({ page }) => {
  const base = responsiveApplication()
  const app = { ...base, step: 2, maxStep: 2 }
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.includes('/applications/' + base.id)) return route.fulfill({ json: app })
    return route.fulfill({ json: [app] })
  })
  await page.goto(`/client/applications/${base.id}/edit?step=2`)
  const steps = page.getByRole('navigation', { name: 'Шаги заявки' })
  await expect(steps.getByRole('button', { name: /Компания.*заполнен$/ })).toBeVisible()
  await page.getByLabel('ФИО', { exact: true }).fill('')
  await expect(steps.getByRole('button', { name: /Компания.*заполнен частично/ })).toBeVisible()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await expect(page.getByText('Укажите ФИО контактного лица')).toBeVisible()
  await expect(steps.getByRole('button', { name: /Компания.*заполнен$/ })).toHaveCount(0)
})

test('история заявки у клиента не показывает технические записи системы', async ({ page }) => {
  const base = responsiveApplication()
  const at = '2026-10-22T03:02:00Z'
  const app = {
    ...base, status: 'declined', submittedAt: at, ownership: 'client',
    decline: { reasons: ['low_score'], comment: 'Оценка риска ниже порога банка.' },
    history: [
      { at, actor: 'Клиент', from: null, to: 'submitted', text: 'Заявка отправлена в банк' },
      { at, actor: 'Система (оценка риска)', from: 'enrichment', to: 'decision', text: 'Оценка риска: 0 из 100, высокий риск, модель stub-rules-v0 (заглушка backend, не ML-модель)' },
      { at, actor: 'Система (правила решения)', from: 'decision', to: 'declined', text: 'Отказ. Причины: оценка риска ниже порога банка' },
    ],
  }
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.includes('/applications/' + base.id)) return route.fulfill({ json: app })
    return route.fulfill({ json: [app] })
  })
  await page.goto(`/client/applications/${base.id}`)
  const history = page.getByRole('region', { name: 'История заявки' })
  await expect(history.getByText('Заявка отправлена в банк')).toBeVisible()
  await expect(history.getByText(/stub-rules|заглушка|Система/)).toHaveCount(0)
})

test('шаги формы: недоступный шаг не выглядит пройденным, хотя данные подставлены (скринридер: «пока недоступен»)', async ({ page }) => {
  const base = responsiveApplication()
  const app = { ...base, step: 1, maxStep: 1 }
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.includes('/applications/' + base.id)) return route.fulfill({ json: app })
    return route.fulfill({ json: [app] })
  })
  await page.goto(`/client/applications/${base.id}/edit?step=1`)
  const steps = page.getByRole('navigation', { name: 'Шаги заявки' })
  await expect(steps.getByRole('button', { name: /Компания.*пока недоступен/ })).toBeVisible()
  await expect(steps.getByRole('button', { name: /Компания.*заполнен$/ })).toHaveCount(0)
})
