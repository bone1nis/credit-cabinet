import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'
import { catalogFixture } from './fixtures/catalog'

const fixture = JSON.parse(readFileSync(new URL('../../docs/ml-examples/cashflow.response.json', import.meta.url), 'utf8'))
const historyFixture = readFileSync(new URL('../../ml/cashflow/data/demo.json', import.meta.url))
const edit = `/client/applications/${applicationId}/edit?step=3`

test('краш-тест запрашивается только после явного остатка, конвертирует агрегаты и не меняет анкету', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  let calls = 0, body: Record<string, unknown> = {}
  await page.route('**/api/cashflow/analyze', async route => {
    calls++
    body = route.request().postDataJSON().financialData
    return route.fulfill({ json: { analysis: fixture } })
  })
  await page.goto(edit)
  await page.getByText('Кредитный краш-тест · дополнительно', { exact: true }).click()
  await expect(page.getByText('Укажите остаток денег на дату расчёта', { exact: true })).toBeVisible()
  expect(calls).toBe(0)
  await page.getByLabel('Остаток денег на дату расчёта, ₽', { exact: true }).fill('300000')
  await expect(page.getByRole('table', { name: 'Прогнозные остатки по месяцам' })).toBeVisible()
  expect(body).toMatchObject({ opening_balance: 300000, monthly_aggregates: { income: 1500000, expense: 1050000 },
    loan: { amount: 4500000, term_months: 36, annual_rate_pct: catalogFixture.find(product => product.id === 'equipment')!.rate * 100 } })
  expect(state.application.form.revenue).toBe(18000000)
  await page.getByLabel('Снижение поступлений, %', { exact: true }).fill('30')
  await expect.poll(() => body.scenario).toMatchObject({ revenue_drop_pct: 30 })
  await page.getByRole('button', { name: 'Сбросить сценарий' }).click()
  await expect.poll(() => body.scenario).toMatchObject({ revenue_drop_pct: 0 })
  await page.getByLabel('История операций для краш-теста').setInputFiles({ name: 'synthetic-history.json', mimeType: 'application/json', buffer: historyFixture })
  await expect(page.getByLabel('Задержка крупнейшего клиента, дней', { exact: true })).toBeVisible()
  await expect.poll(() => body.history_end).toBe('2026-09-30')
  expect(body).not.toHaveProperty('monthly_aggregates')
  expect(state.application.form.revenue).toBe(18000000)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('ошибка ML не подменяется расчётом и не мешает ручной форме; повтор восстанавливает результат', async ({ page }) => {
  await setupResponsiveApi(page)
  let down = true
  await page.route('**/api/cashflow/analyze', route => down
    ? route.fulfill({ status: 503, json: { code: 'service_unavailable', message: 'Краш-тест временно недоступен' } })
    : route.fulfill({ json: { analysis: fixture } }))
  await page.goto(edit)
  await page.getByText('Кредитный краш-тест · дополнительно', { exact: true }).click()
  await page.getByLabel('Остаток денег на дату расчёта, ₽', { exact: true }).fill('0')
  await expect(page.getByTestId('cashflow-error')).toContainText('Краш-тест временно недоступен')
  await expect(page.getByRole('table', { name: 'Прогнозные остатки по месяцам' })).not.toBeVisible()
  await expect(page.getByLabel('Выручка за 12 месяцев', { exact: true })).toBeEditable()
  down = false
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByRole('table', { name: 'Прогнозные остатки по месяцам' })).toBeVisible()
})
