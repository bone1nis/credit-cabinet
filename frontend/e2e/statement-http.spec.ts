import { readFileSync } from 'node:fs'
import { catalogFixture, policyFixture } from './fixtures/catalog'
import { expect, test, type Page } from '@playwright/test'
import type { Application } from '../src/entities/application/model/types'

const id = '0e48d271-4ed2-465f-8036-adfba4610ef7'
const attachment = { id: 'd369e2cd-a888-482e-9ee0-40cdc59bb057', name: 'synthetic-statement.pdf', size: 100, mimeType: 'application/pdf', uploadedAt: '2026-10-21T00:00:00Z', origin: 'application' }
const result = {
  source: 'model', model: 'test-response', periodFrom: '2025-10-01', periodTo: '2026-09-30',
  fields: {
    revenue: { value: 23000000, evidence: 'Синтетический пример: поступления от покупателей 23 000 000 руб.', page: 1, confidence: null },
    expenses: { value: null, evidence: null, page: null, confidence: null },
    payments: { value: 0, evidence: 'Синтетический пример: кредитных платежей нет', page: 2, confidence: null },
  }, warnings: ['Расходы не определены — заполните вручную.'],
}
const analysis = JSON.parse(readFileSync(new URL('../../docs/ml-examples/cashflow.response.json', import.meta.url), 'utf8'))
const cashflowReply = { source: 'statement', periodFrom: '2025-10-01', periodTo: '2026-09-30', operations: 300, openingBalance: 5400000,
  loanAmount: 4500000, loanTerm: 36, rate: 0.2, monthlyPayment: 167236, counterpartiesKnown: true, withLoan: analysis, withoutLoan: analysis }
async function setup(page: Page, failure = false) {
  let application: Application = {
    id, number: 'КЗ-2026-10482', ownership: 'client', product: 'equipment', status: 'draft', version: 1, step: 3, maxStep: 3,
    createdAt: '2026-10-21T00:00:00Z', updatedAt: '2026-10-21T00:00:00Z', history: [], documents: {}, operationIds: [],
    form: { amount: 4500000, term: 36, purpose: 'Покупка нового оборудования', what: 'Ротационная печь и тестомес', inn: '7701234567', company: null, contactName: '', position: '', phone: '', revenue: 1000000, expenses: 600000, debt: 0, payments: 45000, fromStatement: {}, consent: false },
  }
  let calls = 0
  const pasted: string[] = []
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'server-operation-key' } })
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 'test-token' } })
    if (path.endsWith('/client/applications')) return route.fulfill({ json: [application] })
    if (path.endsWith(`/applications/${id}/draft`)) {
      application = { ...application, ...route.request().postDataJSON(), version: application.version + 1 }
      return route.fulfill({ json: application })
    }
    if (path.endsWith(`/applications/${id}`)) return route.fulfill({ json: application })
    if (path.endsWith('/files')) return route.fulfill({ json: attachment })
    if (path.endsWith('/account-turnover')) return route.fulfill({ json: { ...attachment, name: 'Обороты_по_счёту_Альфа-Банк.txt', mimeType: 'text/plain', origin: 'bank_turnover' } })
    if (path.endsWith('/cashflow')) return route.fulfill({ json: cashflowReply })
    if (path.endsWith('/files/statement-text')) {
      pasted.push(route.request().postDataJSON().text)
      return route.fulfill({ json: { ...attachment, name: 'Выписка_1С.txt', mimeType: 'text/plain' } })
    }
    if (path.endsWith('/extract-statement')) {
      calls++
      return failure ? route.fulfill({ status: 503, json: { code: 'extraction_disabled', message: 'Автозаполнение отключено. Заполните показатели вручную.' } }) : route.fulfill({ json: result })
    }
    return route.fulfill({ status: 404, json: { message: 'Unexpected test request: ' + path } })
  })
  await page.goto(`/client/applications/${id}/edit`)
  await expect(page.getByRole('heading', { name: 'Финансовые показатели' })).toBeVisible()
  return { calls: () => calls, saved: () => application, pasted }
}
const upload = (page: Page) => page.getByTestId('file-input-autofill').setInputFiles({ name: attachment.name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic fixture') })

test('HTTP: источники и частичный ответ; только выбранные значения применяются и сохраняются после подтверждения', async ({ page }) => {
  const state = await setup(page)
  await page.setViewportSize({ width: 1440, height: 1080 })
  if (process.env.CAPTURE_ML_BRIEF) await page.screenshot({ path: '../docs/screenshots/finance-manual.png', fullPage: true })
  await upload(page)
  await expect(page.getByText(/Синтетический пример: поступления/)).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Подставить: Расходы за 12 месяцев' })).toBeDisabled()
  await expect(page.getByLabel('Выручка за 12 месяцев', { exact: true })).toHaveValue(/1\D?000\D?000/)
  if (process.env.CAPTURE_ML_BRIEF) await page.screenshot({ path: '../docs/screenshots/finance-review.png', fullPage: true })
  const revenue = page.getByRole('checkbox', { name: 'Подставить: Выручка за 12 месяцев' })
  await revenue.focus()
  await revenue.press('Space')
  await expect(revenue).not.toBeChecked()
  await page.getByRole('button', { name: 'Применить выбранные' }).click()
  await page.getByRole('button', { name: 'Сохранить черновик' }).click()
  await expect.poll(() => state.saved().form.payments).toBe(0)
  expect(state.saved().form.revenue).toBe(1000000)
  expect(state.saved().form.expenses).toBe(600000)
  expect(state.saved().documents.statement?.id).toBe(attachment.id)
  // B01: backend принимает только snake_case; «statement-autofill» давал HTTP 400 при переходе с шага «Финансы».
  expect(state.saved().documents.statement?.origin).toBe('statement_autofill')
  expect(state.calls()).toBe(1)
})

test('HTTP: модель выключена — нет демо-подмены; ручной ввод, файл и переход дальше работают', async ({ page }) => {
  const state = await setup(page, true)
  await page.setViewportSize({ width: 1280, height: 900 })
  await upload(page)
  await expect(page.getByText('Автозаполнение отключено. Заполните показатели вручную.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Применить выбранные' })).toHaveCount(0)
  await page.getByLabel('Выручка за 12 месяцев', { exact: true }).fill('2000000')
  await page.getByRole('button', { name: 'Далее' }).click()
  await expect.poll(() => state.saved().step).toBe(4)
  expect(state.saved().form.revenue).toBe(2000000)
  expect(state.saved().form.fromStatement).toEqual({})
  expect(state.saved().documents.statement?.id).toBe(attachment.id)
  // Ответ сохранения приходит до обновления URL. Не перезагружаем ещё шаг 3.
  await expect(page).toHaveURL(/[?&]step=4(?:&|$)/)
  await page.reload()
  await expect(page.getByText(attachment.name)).toBeVisible()
})

test('HTTP: шаги URL работают с серверным черновиком; история не сбрасывает форму', async ({ page }) => {
  const state = await setup(page)
  await expect(page).toHaveURL(/[?&]step=3(?:&|$)/)
  await page.getByLabel('Выручка за 12 месяцев', { exact: true }).fill('2100000')
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await expect(page).toHaveURL(/[?&]step=4(?:&|$)/)
  await expect.poll(() => state.saved().form.revenue).toBe(2100000)
  await page.goBack()
  await expect(page).toHaveURL(/[?&]step=3(?:&|$)/)
  await expect(page.getByLabel('Выручка за 12 месяцев', { exact: true })).toHaveValue(/2\D?100\D?000/)
  await page.getByRole('button', { name: 'Сохранить черновик' }).click()
  await expect.poll(() => state.saved().step).toBe(3)
  await page.reload()
  await expect(page).toHaveURL(/[?&]step=3(?:&|$)/)
  await expect(page.getByLabel('Выручка за 12 месяцев', { exact: true })).toHaveValue(/2\D?100\D?000/)
  const future = new URL(page.url())
  future.searchParams.set('step', '5')
  await page.goto(future.toString())
  await expect(page).toHaveURL(/[?&]step=4(?:&|$)/)
})

test('HTTP: создание и сохранение без browser crypto используют серверные ID; повтор команды сохраняет ключ', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'crypto', { value: undefined, configurable: true }))
  const state = await setup(page)
  const newId = '62659574-171b-438f-914f-8a6d3966bf0d'
  let saved: Application | null = null
  let keysIssued = 0
  let failKey = true
  const commandKeys: string[] = []
  await page.route('**/api/operations', route => {
    if (failKey) {
      failKey = false
      return route.fulfill({ status: 503, json: { message: 'Не удалось выдать ключ операции' } })
    }
    return route.fulfill({ json: { id: `server-key-${++keysIssued}` } })
  })
  await page.route('**/api/client/application-identity', route => route.fulfill({ json: { id: newId } }))
  await page.route('**/api/client/applications', route => route.fulfill({ json: saved ? [saved] : [] }))
  await page.route(`**/api/applications/${newId}`, route => saved
    ? route.fulfill({ json: saved })
    : route.fulfill({ status: 404, json: { message: 'Заявка не найдена' } }))
  await page.route(`**/api/applications/${newId}/draft`, route => {
    commandKeys.push(route.request().headers()['idempotency-key'])
    // Сервер сохранил команду, но первый ответ потерялся. Повтор не меняет версию.
    saved ??= { ...state.saved(), ...route.request().postDataJSON(), id: newId, version: 1 }
    if (commandKeys.length === 1) return route.fulfill({ status: 503, json: { message: 'Ответ сохранения потерян' } })
    return route.fulfill({ json: saved })
  })
  await page.goto('/client')
  await expect(page.getByRole('heading', { name: 'Заявок пока нет' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Сбросить демо-данные' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Подать заявку' }).click()
  const product = page.getByRole('radio', { name: 'Кредит на оборудование' })
  await product.focus()
  await product.press('Space')
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click()
  await expect(page.getByText('Не удалось выдать ключ операции', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/client\/new$/)
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/applications/${newId}/edit`))
  const save = page.getByRole('button', { name: 'Сохранить черновик' })
  await save.click()
  await expect(page.getByText('Ответ сохранения потерян', { exact: true })).toBeVisible()
  await save.click()
  await expect(page.getByText('Черновик сохранён — вернуться к нему можно из списка заявок')).toBeVisible()
  expect(commandKeys).toEqual(['server-key-2', 'server-key-2'])
  expect(keysIssued).toBe(2)
  expect(saved!.id).toBe(newId)
  await page.reload()
  await expect(page).toHaveURL(new RegExp(`/applications/${newId}/edit`))
  await expect(save).toBeVisible()
})

test('HTTP: решение появляется без перезагрузки; принятие, отмена подписания, ошибка и выдача сохраняют условия банка', async ({ page }) => {
  const state = await setup(page)
  const offer = { amount: 3700000, term: 48, reason: 'dti' as const, comment: 'Сумма снижена для уменьшения нагрузки', validUntil: '2099-10-28T00:00:00Z' }
  Object.assign(state.saved(), { status: 'manual_review' })
  await page.route(`**/api/applications/${id}/offer-response`, route => {
    Object.assign(state.saved(), { status: 'signing', version: state.saved().version + 1 })
    return route.fulfill({ json: state.saved() })
  })
  let signCalls = 0
  const signKeys: string[] = []
  await page.route(`**/api/applications/${id}/sign`, route => {
    signCalls++
    signKeys.push(route.request().headers()['idempotency-key'])
    expect(route.request().headers()['if-match']).toBe('3')
    if (signCalls === 1) return route.fulfill({ status: 503, json: { message: 'Не удалось завершить выдачу. Повторите подписание.' } })
    Object.assign(state.saved(), {
      status: 'issued', version: state.saved().version + 1,
      history: [{ at: '2026-10-21T00:00:00Z', actor: 'Клиент', from: 'signing', to: 'issued', text: 'Подписание и выдача (имитация)' }],
    })
    return route.fulfill({ json: state.saved() })
  })
  await page.goto(`/client/applications/${id}`)
  await expect(page.getByRole('heading', { name: 'Заявку рассматривает специалист банка' })).toBeVisible()
  // Изменение на стороне банка: открытая карточка должна увидеть его сама.
  Object.assign(state.saved(), { status: 'counter_offer', offer, version: 2 })
  await expect(page.getByRole('heading', { name: 'Банк предлагает другие условия' })).toBeVisible({ timeout: 8000 })
  await page.getByRole('button', { name: 'Принять предложение' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Принять', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Предложение принято' })).toBeVisible()
  await page.getByRole('link', { name: 'Перейти к заявке' }).click()
  const sign = page.getByRole('button', { name: 'Подписать договор', exact: true })
  await sign.click()
  await expect(page.getByRole('dialog')).toContainText(/3\D?700\D?000/)
  await expect(page.getByRole('dialog')).toContainText('48 месяцев')
  await expect(page.getByRole('dialog')).toContainText('Приложение 1. График платежей')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(signCalls).toBe(0)
  await sign.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox', { name: /согласен с условиями/ }).check({ force: true })
  await dialog.getByRole('button', { name: 'Получить код для подписи', exact: true }).click()
  // Код приходит уведомлением кабинета и сам подставляется в поле.
  await expect(page.getByRole('status', { name: /push-уведомления Альфа-Бизнес/ })).toBeVisible()
  const field = dialog.getByLabel('Код подтверждения', { exact: true })
  await expect(field).toHaveValue(/^\d{4}$/)
  const code = await field.inputValue()
  // Неверный код (настоящий — от 1000) не вызывает подписание.
  await field.fill('0000')
  const confirm = dialog.getByRole('button', { name: 'Подписать и получить кредит' })
  await confirm.click()
  await expect(dialog).toContainText('Неверный код')
  expect(signCalls).toBe(0)
  await field.fill(code)
  await confirm.click()
  await expect(page.getByText('Не удалось завершить выдачу. Повторите подписание.', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Кредит выдан', exact: true })).toHaveCount(0)
  await confirm.click()
  await expect(page.getByRole('heading', { name: 'Кредит выдан', exact: true })).toBeVisible()
  expect(signKeys).toEqual(['server-operation-key', 'server-operation-key'])
  expect(state.saved().status).toBe('issued')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Кредит выдан', exact: true })).toBeVisible()
  await expect(page.getByText(/Кредитный договор № КД-/)).toBeVisible()
  await expect(page.locator('[data-state="done"]')).toHaveCount(7)
  await page.getByRole('link', { name: 'Все заявки', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Подать заявку', exact: true })).toBeVisible()
  await expect(page.getByTestId('application-row')).toContainText(/3\D?700\D?000/)
  await expect(page.getByTestId('application-row')).toContainText('48 месяцев')
})

test('вставленный текст выписки 1С идёт тем же путём, что и файл: разбор, проверка, подстановка', async ({ page }) => {
  const state = await setup(page)
  await page.getByRole('button', { name: 'Вставить текст', exact: true }).click()
  const field = page.getByLabel('Вставьте текст выписки', { exact: true })
  await expect(page.getByRole('button', { name: 'Разобрать текст', exact: true })).toBeDisabled()
  await field.fill(['1CClientBankExchange', 'ВерсияФормата=1.03', 'РасчСчет=40702810100000000001'].join(String.fromCharCode(10)))
  await page.getByRole('button', { name: 'Разобрать текст', exact: true }).click()
  await expect(page.getByText(/Синтетический пример: поступления/)).toBeVisible()
  expect(state.pasted).toHaveLength(1)
  expect(state.pasted[0]).toContain('1CClientBankExchange')
  await expect(field).toHaveCount(0)
  await page.getByRole('button', { name: 'Применить выбранные' }).click()
  await expect(page.getByLabel('Выручка за 12 месяцев', { exact: true })).toHaveValue(/23\D?000\D?000/)
})

test('обороты по счёту в Альфа-Банке → проверка значений → короткий итог стресс-теста', async ({ page }) => {
  const state = await setup(page)
  await page.getByRole('button', { name: 'Взять обороты по счёту в Альфа-Банке', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Применить выбранные' })).toBeVisible()
  await page.getByRole('button', { name: 'Применить выбранные' }).click()
  await expect(page.getByText(/Минимальный остаток за \d+ мес\./)).toBeVisible()
  await expect(page.getByText('Из оборотов по счёту в Альфа-Банке — проверьте значение').first()).toBeVisible()
  await page.getByRole('button', { name: 'Сохранить черновик' }).click()
  await expect.poll(() => state.saved().documents.statement?.origin).toBe('bank_turnover')
})
