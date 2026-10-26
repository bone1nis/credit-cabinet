import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'

// Ответ ML (AnalyzeResponse) из примеров контракта; backend возвращает его дважды — с кредитом и без кредита.
const analysis = JSON.parse(readFileSync(new URL('../../docs/ml-examples/cashflow.response.json', import.meta.url), 'utf8'))
const withGap = { ...analysis, scenario: { ...analysis.scenario, minimum_balance: -48947, cash_gap: 48947, first_gap_date: '2027-02-28' } }
const response = (scenario = analysis.scenario) => ({
  source: 'statement', periodFrom: '2025-10-01', periodTo: '2026-09-30', operations: 312, openingBalance: 150000,
  loanAmount: 4500000, loanTerm: 36, rate: 0.21, monthlyPayment: 169538, counterpartiesKnown: true,
  withLoan: { ...analysis, scenario }, withoutLoan: analysis,
})

async function cashflow(page: Page, reply: (body: Record<string, unknown>) => object | number) {
  const bodies: Record<string, unknown>[] = []
  await page.route(`**/api/applications/${applicationId}/cashflow`, route => {
    const body = route.request().postDataJSON()
    bodies.push(body)
    const result = reply(body)
    return typeof result === 'number'
      ? route.fulfill({ status: result, json: { code: 'service_unavailable', message: 'Сервис стресс-теста временно недоступен.' } })
      : route.fulfill({ json: result })
  })
  return bodies
}

test('после подстановки значений из выписки на шаге «Финансы» — короткий итог стресс-теста', async ({ page }) => {
  await setupResponsiveApi(page)
  const bodies = await cashflow(page, () => response(withGap.scenario))
  await page.goto(`/client/applications/${applicationId}/edit?step=3`)
  await page.getByTestId('file-input-autofill').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') })
  await page.getByRole('button', { name: 'Применить выбранные' }).click()
  await expect(page.getByText(/Минимальный остаток за \d+ мес\./)).toBeVisible()
  await expect(page.getByText(/Кассовый разрыв с 28\.02\.2027/)).toBeVisible()
  await expect(page.getByText(/Сценарии — в карточке заявки после отправки/)).toBeVisible()
  // Вход ML собирает backend: клиент передаёт сценарий, только что загруженную выписку и значения полей на экране.
  expect(bodies.at(-1)).toMatchObject({ revenueDropPct: 0, expensesGrowthPct: 0, clientDelayDays: 0, statementFileId: '82f4bb43-9ea3-4376-9005-b7daf7747625' })
  await expect(page.getByText(/JSON|Остаток денег на дату расчёта/)).toHaveCount(0)
  // Правка поля пересчитывает график без сохранения черновика.
  await page.getByLabel('Выручка за 12 месяцев', { exact: true }).fill('30000000')
  await expect.poll(() => bodies.at(-1)?.revenue).toBe(30000000)
})

for (const width of [1280, 390]) {
  test(`карточка заявки: сценарии «что будет с деньгами» с задержкой пересчёта (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const state = await setupResponsiveApi(page)
    state.application.status = 'manual_review'
    state.application.submittedAt = '2026-10-21T00:00:00Z'
    const bodies = await cashflow(page, body => response(Number(body.revenueDropPct) >= 20 ? withGap.scenario : analysis.scenario))
    await page.goto(`/client/applications/${applicationId}`)
    const block = page.getByRole('region', { name: 'Что будет с деньгами бизнеса' })
    await expect(block).toContainText('По операциям выписки за 01.10.2025 — 30.09.2026')
    await expect(block.getByRole('columnheader', { name: /С кредитом 4\D?500\D?000/ })).toBeVisible()
    await expect(block).toContainText('Сценарная оценка, не решение банка.')
    const slider = block.getByRole('group', { name: 'Поступления ниже' }).getByRole('slider')
    await slider.focus()
    for (let i = 0; i < 4; i++) await slider.press('ArrowRight')
    await expect.poll(() => bodies.at(-1)?.revenueDropPct).toBe(20)
    await expect(block).toContainText('с 28.02.2027')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
  })
}

test('сбой стресс-теста не мешает карточке и анкете: сообщение и повтор', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  state.application.status = 'manual_review'
  let down = true
  await cashflow(page, () => (down ? 503 : response()))
  await page.goto(`/client/applications/${applicationId}`)
  const block = page.getByRole('region', { name: 'Что будет с деньгами бизнеса' })
  await expect(block).toContainText('Сервис стресс-теста временно недоступен.')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  down = false
  await block.getByRole('button', { name: 'Повторить' }).click()
  await expect(block.getByRole('columnheader', { name: /С кредитом/ })).toBeVisible()
})

test('без выписки — оценка по годовым цифрам анкеты с явной пометкой', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  state.application.status = 'manual_review'
  await cashflow(page, () => ({ ...response(), source: 'form_aggregates', periodFrom: null, periodTo: null, counterpartiesKnown: false }))
  await page.goto(`/client/applications/${applicationId}`)
  const block = page.getByRole('region', { name: 'Что будет с деньгами бизнеса' })
  await expect(block).toContainText('Оценка по годовым цифрам анкеты')
  await expect(block).toContainText('Задержку клиента можно задать, когда в выписке видны плательщики.')
})
