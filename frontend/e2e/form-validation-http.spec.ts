import { catalogFixture, policyFixture } from './fixtures/catalog'
import { expect, test, type Page } from '@playwright/test'
import type { Application } from '../src/entities/application/model/types'

const id = '5b1f2c52-37c3-4e6d-95b9-0f7e4cb0c0a1'
const at = '2026-10-21T00:00:00Z'

type Reply = { status: number; json: unknown } | null

/** Черновик на шаге «Финансы»; saveReply позволяет подставить ответ сервера на «Далее». */
async function setup(page: Page, patch: Partial<Application['form']> = {}, saveReply: () => Reply = () => null) {
  let application: Application = {
    id, number: 'КЗ-2026-10483', ownership: 'client', product: 'equipment', status: 'draft', version: 1, step: 3, maxStep: 3,
    createdAt: at, updatedAt: at, history: [], documents: {}, operationIds: [],
    form: { amount: 4500000, term: 36, purpose: 'Покупка нового оборудования', what: 'Ротационная печь и тестомес', inn: '7701234567', company: null, contactName: '', position: '', phone: '', revenue: null, expenses: null, debt: null, payments: null, fromStatement: {}, consent: false, ...patch },
  }
  const saves: unknown[] = []
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'server-operation-key' } })
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 'test-token' } })
    if (path.endsWith('/client/applications')) return route.fulfill({ json: [application] })
    if (path.endsWith(`/applications/${id}/draft`)) {
      saves.push(route.request().postDataJSON())
      const reply = saveReply()
      if (reply) return route.fulfill(reply)
      application = { ...application, ...route.request().postDataJSON(), version: application.version + 1 }
      return route.fulfill({ json: application })
    }
    if (path.endsWith(`/applications/${id}`)) return route.fulfill({ json: application })
    return route.fulfill({ status: 404, json: { message: 'Unexpected test request: ' + path } })
  })
  await page.goto(`/client/applications/${id}/edit`)
  await expect(page.getByRole('heading', { name: 'Финансовые показатели' })).toBeVisible()
  return { saves: () => saves }
}

const next = (page: Page) => page.getByRole('button', { name: 'Далее' })

test('сводка ошибок внизу считает оставшиеся поля и исчезает, а не показывает «: 0»', async ({ page }) => {
  await setup(page)
  await next(page).click()
  await expect(page.getByText('Исправьте отмеченные поля: 4')).toBeVisible()
  for (const [label, value] of [['Выручка за 12 месяцев', '1000000'], ['Расходы за 12 месяцев', '500000'], ['Остаток долга по кредитам и лизингу', '0']] as const)
    await page.getByLabel(label, { exact: true }).fill(value)
  await expect(page.getByText('Исправьте отмеченное поле')).toBeVisible()
  await page.getByLabel('Платежи по ним в месяц', { exact: true }).fill('0')
  await expect(page.getByText(/Исправьте отмеченн/)).toHaveCount(0)
})

test('B02: пустой шаг называет каждое обязательное поле, фокус на первом, исправленное поле очищается отдельно', async ({ page }) => {
  const state = await setup(page)
  await next(page).click()
  await expect(page.getByText('Укажите выручку за 12 месяцев')).toBeVisible()
  await expect(page.getByText('Укажите расходы за 12 месяцев')).toBeVisible()
  await expect(page.getByText('Если кредитов и лизинга нет, укажите 0')).toBeVisible()
  await expect(page.getByText('Если платежей нет, укажите 0')).toBeVisible()
  await expect(page.getByLabel('Выручка за 12 месяцев', { exact: true })).toBeFocused()
  // текст ошибки связан с полем для скринридера
  const revenue = page.getByLabel('Выручка за 12 месяцев', { exact: true })
  await expect(revenue).toHaveAttribute('aria-describedby', /field-error-/)
  await expect(page.locator('#' + (await revenue.getAttribute('aria-describedby')))).toHaveText('Укажите выручку за 12 месяцев')
  expect(state.saves()).toHaveLength(0) // клиентская проверка не отправляет заведомо неполный шаг

  await page.getByLabel('Выручка за 12 месяцев', { exact: true }).fill('1000000')
  await expect(page.getByText('Укажите выручку за 12 месяцев')).toHaveCount(0)
  await expect(revenue).not.toHaveAttribute('aria-describedby', /./) // у исправленного поля связи нет
  await expect(page.getByText('Укажите расходы за 12 месяцев')).toBeVisible()
})

test('B02: ноль — допустимое значение долга и платежей, а не пропуск', async ({ page }) => {
  const state = await setup(page, { revenue: 1000000, expenses: 600000, debt: 0, payments: 0 })
  await next(page).click()
  await expect.poll(() => state.saves().length).toBe(1)
  await expect(page.getByRole('heading', { name: 'Документы' })).toBeVisible()
})

test('B02: серверные fields показываются у своего поля и переводят на него фокус', async ({ page }) => {
  const reply: Reply = { status: 400, json: { code: 'validation_failed', message: 'Проверьте поля', fields: { expenses: 'Расходы вне допустимого диапазона' } } }
  await setup(page, { revenue: 1000000, expenses: 600000, debt: 0, payments: 0 }, () => reply)
  await next(page).click()
  await expect(page.getByText('Расходы вне допустимого диапазона')).toBeVisible()
  await expect(page.getByLabel('Расходы за 12 месяцев', { exact: true })).toBeFocused()
  await expect(page.getByLabel('Выручка за 12 месяцев', { exact: true })).not.toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('heading', { name: 'Финансовые показатели' })).toBeVisible()
})

test('B02: техническая ошибка не подсвечивает поля и позволяет повторить', async ({ page }) => {
  let fail = true
  await setup(page, { revenue: 1000000, expenses: 600000, debt: 0, payments: 0 }, () => (fail ? { status: 500, json: { code: 'server_error', message: 'Сервис временно недоступен' } } : null))
  await next(page).click()
  await expect(page.getByText('Сервис временно недоступен')).toBeVisible()
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0)
  fail = false
  await next(page).click()
  await expect(page.getByRole('heading', { name: 'Документы' })).toBeVisible()
})

test('B03: один заполненный показатель — шаг «частично», полный набор — «заполнен»; недоступные шаги не помечены', async ({ page }) => {
  await setup(page, { revenue: 1000000 })
  const steps = page.getByRole('navigation', { name: 'Шаги заявки' })
  await expect(steps.getByRole('button', { name: /Финансы.*заполнен частично/ })).toBeVisible()
  await expect(steps.getByRole('button', { name: /Документы.*пока недоступен/ })).toBeVisible()
  await expect(steps.getByRole('button', { name: /Параметры.*заполнен$/ })).toBeVisible()

  await page.getByLabel('Расходы за 12 месяцев', { exact: true }).fill('600000')
  await page.getByLabel('Остаток долга по кредитам и лизингу').fill('0')
  await page.getByLabel('Платежи по ним в месяц').fill('0')
  await expect(steps.getByRole('button', { name: /Финансы.*заполнен$/ })).toBeVisible()

  await page.getByLabel('Платежи по ним в месяц').clear()
  await expect(steps.getByRole('button', { name: /Финансы.*заполнен частично/ })).toBeVisible()
})

test('B03: «Что понадобится» отражает фактические данные, а не пройденные шаги', async ({ page }) => {
  await setup(page, { revenue: 1000000 })
  const needs = page.getByRole('region', { name: 'Что понадобится' })
  await expect(needs.getByText('Выручка и расходы за 12 месяцев').locator('..')).toContainText('Заполнено частично')
  await page.getByLabel('Расходы за 12 месяцев', { exact: true }).fill('600000')
  await expect(needs.getByText('Выручка и расходы за 12 месяцев').locator('..')).toContainText('Готово')
})

test('B04: остаток после расходов пересчитывается сразу, без нулевой подстановки и зелёного вывода при минусе', async ({ page }) => {
  await setup(page)
  const net = page.getByTestId('net-flow')
  await expect(net).toContainText('недостаточно данных')
  await page.getByLabel('Выручка за 12 месяцев', { exact: true }).fill('1200000')
  await expect(net).toContainText('недостаточно данных')
  await page.getByLabel('Расходы за 12 месяцев', { exact: true }).fill('600000')
  await expect(net).toContainText(/50\D?000/)
  await page.getByLabel('Расходы за 12 месяцев', { exact: true }).fill('1800000')
  await expect(net).toContainText('больше выручки')
  await expect(net).toContainText(/[-−]50\D?000/)
  await page.getByLabel('Расходы за 12 месяцев', { exact: true }).clear()
  await expect(net).toContainText('недостаточно данных')
})
