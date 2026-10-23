import { expect, test, type Route } from '@playwright/test'
import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'

const edit = `/client/applications/${applicationId}/edit?step=1`
const response = (debtLoad: number | null, monthlyPayment = 123456) => ({
  scoring: null, outlook: null, needsAnalyst: true, counterAmount: null, counterTerm: null,
  monthlyPayment, debtLoad, explanation: 'Предварительный расчёт', trace: [],
})

test('слайдеры используют общий debounce 400 мс и серверный порог, равенство допустимо', async ({ page }) => {
  await setupResponsiveApi(page)
  await page.clock.install({ time: new Date('2026-10-21T12:00:00Z') })
  await page.clock.pauseAt(new Date('2026-10-21T12:00:01Z'))
  await page.route('**/api/credit-policy', route => route.fulfill({ json: { maxDebtLoad: 0.22 } }))
  const calls: unknown[] = []
  await page.route('**/what-if', route => {
    calls.push(route.request().postDataJSON())
    return route.fulfill({ json: response(0.22) })
  })
  await page.goto(edit)
  await expect(page.getByLabel('Сумма кредита', { exact: true })).toBeVisible()
  const amount = page.getByRole('group', { name: 'Сумма кредита, ползунок' }).getByRole('slider')
  await amount.focus()
  await amount.press('ArrowRight')
  await amount.press('ArrowRight')
  await page.getByLabel('Срок', { exact: true }).fill('48')
  await page.clock.runFor(399)
  expect(calls).toEqual([])
  await page.clock.runFor(1)
  await expect.poll(() => calls).toEqual([{ amount: 4700000, term: 48 }])
  const summary = page.getByLabel('Ваша заявка', { exact: true })
  await expect(summary).toContainText('123 456')
  await expect(summary).toContainText('22%')
  await expect(summary).toContainText('В пределах нормы')
  await expect(summary.locator('.cabinet-status-green')).toContainText('22%')
  await expect(summary).toContainText('не одобрение кредита')
})

test('поздний ответ игнорируется, ошибка не заменяется расчётом, повтор восстанавливает нагрузку', async ({ page }) => {
  await setupResponsiveApi(page)
  let release!: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  let calls = 0
  let last!: Route
  await page.route('**/what-if', async route => {
    calls++
    last = route
    if (calls === 1) {
      await delayed
      await route.fulfill({ json: response(0.99, 999999) }).catch(() => {})
    } else if (calls === 2) {
      await route.fulfill({ status: 503, json: { message: 'Расчёт временно недоступен' } })
    } else await route.fulfill({ json: response(0.47) })
  })
  await page.goto(edit)
  await expect.poll(() => calls).toBe(1)
  await page.getByLabel('Сумма кредита', { exact: true }).fill('3000000')
  await expect.poll(() => calls).toBe(2)
  const summary = page.getByLabel('Ваша заявка', { exact: true })
  await expect(summary).toContainText('Расчёт временно недоступен')
  expect(last.request().postDataJSON()).toEqual({ amount: 3000000, term: 36 })
  release()
  await expect(summary).not.toContainText('99%')
  await expect(summary).not.toContainText('999 999')
  await expect(summary).not.toContainText('164 952')
  await summary.getByRole('button', { name: 'Повторить расчёт' }).click()
  await expect(summary).toContainText('Высокая нагрузка, банк может изменить условия')
  await expect(summary.locator('.cabinet-status-red')).toContainText('47%')
  await page.screenshot({ path: '/tmp/alpha-what-if-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 375, height: 900 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await page.screenshot({ path: '/tmp/alpha-what-if-mobile.png', fullPage: true })
})

test('неизвестная нагрузка нейтральна и не выдаётся за ноль', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  state.application.form.payments = null
  await page.route('**/what-if', route => route.fulfill({ json: response(null) }))
  await page.goto(edit)
  const summary = page.getByLabel('Ваша заявка', { exact: true })
  // Финансы ещё не заполнены — нагрузка появится после соответствующего раздела.
  await expect(summary).toContainText('Нагрузку покажем после раздела «Финансы»')
  await expect(summary).not.toContainText('В пределах нормы')
  await expect(summary.locator('.cabinet-status-green, .cabinet-status-red')).toHaveCount(0)
})

test('несохранённый черновик не вызывает what-if и не создаёт скрытого сохранения', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  state.application.version = 0
  let calls = 0
  await page.route('**/what-if', route => { calls++; return route.fulfill({ json: response(null) }) })
  await page.goto(edit)
  await page.getByLabel('Сумма кредита', { exact: true }).fill('3000000')
  await expect(page.getByLabel('Ваша заявка', { exact: true })).toContainText('Сохраните черновик')
  await page.waitForTimeout(500)
  expect(calls).toBe(0)
  expect(state.application.version).toBe(0)
})

test('изменённые несохранённые финансы блокируют устаревшую нагрузку', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  await page.route('**/draft', async route => {
    const payload = route.request().postDataJSON()
    Object.assign(state.application, payload, { version: state.application.version + 1 })
    await route.fulfill({ json: state.application })
  })
  let calls = 0
  await page.route('**/what-if', route => { calls++; return route.fulfill({ json: response(0.22) }) })
  await page.goto(edit)
  await expect(page.getByLabel('Ваша заявка', { exact: true })).toContainText('В пределах нормы')
  await page.getByText('Финансы', { exact: true }).click()
  await page.getByLabel('Выручка за 12 месяцев', { exact: true }).fill('20000000')
  await page.getByText('Параметры', { exact: true }).click()
  const summary = page.getByLabel('Ваша заявка', { exact: true })
  await expect(summary).toContainText('Сохраните изменения данных')
  await expect(summary).not.toContainText('В пределах нормы')
  await page.waitForTimeout(500)
  expect(calls).toBe(1)
  await page.getByRole('button', { name: 'Сохранить черновик', exact: true }).click()
  // Во время пересчёта прежняя нагрузка остаётся приглушённой, затем приходит новый расчёт.
  await expect.poll(() => calls).toBe(2)
  await expect(summary).toContainText('В пределах нормы')
  await expect(summary.locator('.client-form__figure_pending')).toHaveCount(0)
})
