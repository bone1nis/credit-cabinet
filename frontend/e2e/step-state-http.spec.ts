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
  // К7: история клиента свёрнута — раскрываем.
  await page.getByText('История изменений', { exact: true }).click()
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

async function routeDraft(page: import('@playwright/test').Page, app: ReturnType<typeof responsiveApplication>) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.endsWith('/what-if')) return route.fulfill({ status: 503, json: { message: 'нет расчёта' } })
    if (path.includes('/applications/' + app.id)) return route.fulfill({ json: app })
    return route.fulfill({ json: [app] })
  })
}

test('А1: переход между шагами без правок не включает «Есть несохранённые изменения»', async ({ page }) => {
  const app = { ...responsiveApplication(), step: 1, maxStep: 5 }
  await routeDraft(page, app)
  await page.goto(`/client/applications/${app.id}/edit?step=1`)
  await expect(page.getByText(/Черновик сохранён в/)).toBeVisible()
  await page.getByRole('navigation', { name: 'Шаги заявки' }).getByRole('button', { name: /Финансы/ }).click()
  await expect(page.getByRole('heading', { name: 'Финансовые показатели' })).toBeVisible()
  await expect(page.getByText(/Черновик сохранён в/)).toBeVisible()
  await expect(page.getByText(/Есть несохранённые изменения/)).toHaveCount(0)
  // Правка поля по-прежнему отмечается.
  await page.getByLabel('Выручка за 12 месяцев').fill('19 000 000')
  await expect(page.getByText(/Есть несохранённые изменения/)).toBeVisible()
})

for (const width of [1280, 390]) {
  test(`смена шага со дна страницы возвращает шкалу шагов в зону видимости (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    const app = { ...responsiveApplication(), step: 1, maxStep: 2 }
    await routeDraft(page, app)
    await page.goto(`/client/applications/${app.id}/edit?step=1`)
    const steps = page.getByRole('navigation', { name: 'Шаги заявки' })
    await expect(steps).toBeVisible()
    // Первое открытие не прокручивает страницу.
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await page.getByRole('button', { name: 'Далее', exact: true }).scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    expect(await steps.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(0)
    await page.getByRole('button', { name: 'Далее', exact: true }).click()
    const heading = page.getByRole('heading', { name: 'Компания', level: 2 })
    await expect(heading).toBeFocused()
    await expect.poll(() => steps.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(-1)
    // «Назад» со дна — так же.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await page.getByRole('button', { name: 'Назад', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Параметры кредита', level: 2 })).toBeFocused()
    await expect.poll(() => steps.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(-1)
  })
}
