import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'

const answer = JSON.parse(readFileSync(new URL('../../ml/assistant/examples/cashflow.response.json', import.meta.url), 'utf8'))
const reply = {
  contextId: answer.context_id, mode: answer.mode, model: answer.model, fallbackReason: answer.fallback_reason,
  intent: answer.intent, modelIntent: answer.model_intent, answer: answer.answer, citations: answer.citations,
  suggestedQuestions: answer.suggested_questions, requiresHuman: answer.requires_human, warnings: answer.warnings,
}
// Чат в Compose включён по умолчанию (CHAT_MODE=Http); в этих тестах состояние задаёт ответ backend.
const enableAssistant = (page: import('@playwright/test').Page) =>
  page.route('**/api/assistant/status', route => route.fulfill({ json: { enabled: true } }))

test('помощник выключен по умолчанию: без enabled=true блок чата не показывается', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  state.application.status = 'manual_review'
  await page.goto(`/client/applications/${applicationId}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText('Обсудить результат с помощником', { exact: true })).toHaveCount(0)
})

test('чат заявки не отправляет банковский контекст; сбой не блокирует страницу, ответ выводится как текст', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  await enableAssistant(page)
  state.application.status = 'manual_review'
  let down = true
  let body: Record<string, unknown> = {}
  const unsafe = '<img src=x onerror="window.assistantInjected=true">'
  await page.route(`**/api/applications/${applicationId}/assistant/chat`, route => {
    body = route.request().postDataJSON()
    return down ? route.fulfill({ status: 503, json: { code: 'service_unavailable', message: 'Помощник временно недоступен' } })
      : route.fulfill({ json: { ...reply, answer: unsafe, mode: 'llm', model: 'synthetic-test-model', modelIntent: reply.intent, fallbackReason: null } })
  })
  await page.goto(`/client/applications/${applicationId}`)
  await page.getByText('Обсудить результат с помощником', { exact: true }).click()
  await page.getByLabel('Вопрос помощнику', { exact: true }).fill('Почему заявка не прошла?')
  await page.getByRole('button', { name: 'Получить пояснение', exact: true }).click()
  await expect(page.getByTestId('assistant-error')).toContainText('Помощник временно недоступен')
  await expect(page.getByText('Заявку рассматривает специалист банка', { exact: true })).toBeVisible()
  expect(body).toMatchObject({ expectedVersion: 1, history: [], contextId: null })
  expect(body).not.toHaveProperty('context'); expect(body).not.toHaveProperty('financialData')
  down = false
  await page.getByRole('button', { name: 'Получить пояснение', exact: true }).click()
  await expect(page.getByRole('log')).toContainText(unsafe)
  await expect(page.getByRole('log').locator('img')).toHaveCount(0)
  expect(await page.evaluate(() => 'assistantInjected' in window)).toBe(false)
})

test('устаревшая заявка очищает переписку и предлагает обновление, а не показывает старый ответ', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  await enableAssistant(page)
  state.application.status = 'manual_review'
  let stale = false
  await page.route(`**/api/applications/${applicationId}/assistant/chat`, route => stale
    ? route.fulfill({ status: 409, json: { code: 'chat_context_stale', message: 'Результаты изменились. Обновите страницу.' } })
    : route.fulfill({ json: reply }))
  await page.goto(`/client/applications/${applicationId}`)
  await page.getByText('Обсудить результат с помощником', { exact: true }).click()
  await page.getByLabel('Вопрос помощнику', { exact: true }).fill('Что дальше?')
  await page.getByRole('button', { name: 'Получить пояснение', exact: true }).click()
  await expect(page.getByRole('log')).toContainText('Что дальше?')
  stale = true
  await page.getByLabel('Вопрос помощнику', { exact: true }).fill('Поясни подробнее')
  await page.getByRole('button', { name: 'Получить пояснение', exact: true }).click()
  await expect(page.getByTestId('assistant-error')).toContainText('Результаты изменились')
  await expect(page.getByRole('log')).toBeEmpty()
  await expect(page.getByRole('button', { name: 'Обновить страницу', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Получить пояснение', exact: true })).toBeDisabled()
})
