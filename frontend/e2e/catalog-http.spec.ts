import { expect, test } from '@playwright/test'
import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'
import { catalogFixture } from './fixtures/catalog'

const edit = `/client/applications/${applicationId}/edit`

test('каталог и форма используют изменённые серверные условия, цели и ставку', async ({ page }) => {
  await setupResponsiveApi(page)
  const changed = catalogFixture.map(p => p.id === 'equipment' ? {
    ...p, name: 'Оборудование по условиям API', minAmount: 750000, maxAmount: 9000000,
    minTerm: 10, maxTerm: 50, rate: 0, purposes: ['Новая цель из API'],
  } : p)
  await page.route('**/api/products', route => route.fulfill({ json: changed }))
  await page.goto('/client/new')
  await expect(page.getByRole('radio', { name: 'Оборудование по условиям API', exact: true })).toBeVisible()
  await expect(page.getByText('Ставка для расчёта 0% годовых', { exact: false })).toBeAttached()
  await expect(page.locator('.client-product__rate b').filter({ hasText: /^0%$/ })).toBeVisible()
  await page.goto(edit)
  await expect(page.getByRole('radio', { name: 'Новая цель из API' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Сумма кредита, ползунок' }).getByRole('slider')).toHaveAttribute('aria-valuemin', /^750000(?:\.0+)?$/)
  await expect(page.getByRole('group', { name: 'Срок, ползунок' }).getByRole('slider')).toHaveAttribute('aria-valuemax', /^50(?:\.0+)?$/)
  await expect(page.getByText('Предварительный расчёт по ставке', { exact: false })).toContainText('0%')
  await expect(page.getByRole('button', { name: 'Заполнить тестовыми данными' })).toHaveCount(0)
})

test('сбой каталога блокирует форму без локальной подмены, повтор восстанавливает экран', async ({ page }) => {
  await setupResponsiveApi(page)
  let down = true
  await page.route('**/api/products', route => down
    ? route.fulfill({ status: 503, json: { message: 'Каталог банка недоступен' } })
    : route.fulfill({ json: catalogFixture }))
  await page.goto('/client/new')
  await expect(page.getByText('Каталог банка недоступен')).toBeVisible()
  await expect(page.getByRole('radiogroup', { name: 'Продукт' })).toHaveCount(0)
  down = false
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByRole('radiogroup', { name: 'Продукт' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Сбросить демо-данные' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Клиент без заявок' })).toHaveCount(0)
})

test('обязательность документов берётся из продукта API, а не названия документа', async ({ page }) => {
  await setupResponsiveApi(page)
  await page.route('**/api/products', route => route.fulfill({ json: catalogFixture.map(p => p.id === 'equipment'
    ? { ...p, requiredDocuments: ['reports'], optionalDocuments: ['statement'] } : p) }))
  await page.goto(`${edit}?step=4`)
  // Обязательность — по умолчанию: плашка только у необязательных (Д1).
  await expect(page.getByRole('group', { name: /Бухгалтерская отчётность/ })).not.toContainText('бязательно')
  await expect(page.getByRole('group', { name: /Выписка по расчётному счёту/ })).toContainText('Необязательно')
  await page.getByRole('button', { name: /^(Далее|К проверке)$/ }).click()
  await expect(page.getByRole('group', { name: /Бухгалтерская отчётность/ })).toContainText('Загрузите документ')
  await expect(page.getByRole('group', { name: /Выписка по расчётному счёту/ })).not.toContainText('Загрузите документ')
})

test('банковский экран показывает настроенный сервером порог нагрузки', async ({ page }) => {
  const state = await setupResponsiveApi(page)
  state.application.status = 'manual_review'
  await page.route('**/api/credit-policy', route => route.fulfill({ json: { maxDebtLoad: 0.22 } }))
  await page.goto(`/bank/applications/${applicationId}`)
  await expect(page.getByText('Платежи к чистому потоку, ориентир до 22%')).toBeVisible()
  await expect(page.getByText(/при ориентире до 22%/)).toBeVisible()
})


for (const status of ['draft', 'manual_review', 'signing'] as const) {
  test(`новая заявка доступна при существующей заявке в статусе ${status}`, async ({ page }) => {
    const state = await setupResponsiveApi(page)
    state.application.status = status
    if (status === 'signing') state.application.offer = {
      amount: 3700000, term: 48, reason: 'dti', comment: 'Согласованные условия', validUntil: '2099-01-01T00:00:00Z',
    }
    state.showApplication()
    await page.setViewportSize({ width: 375, height: 900 })
    await page.goto('/client')
    await expect(page.getByRole('listitem').filter({ hasText: state.application.number })).toBeVisible()
    const create = page.getByRole('link', { name: 'Подать заявку', exact: true })
    await expect(create).toBeVisible()
    await expect(create).toHaveAttribute('href', '/client/new')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    if (status === 'signing') await expect(page.getByRole('link', { name: 'Подписать договор', exact: true }).first()).toBeVisible()
    if (status === 'draft') await expect(page.getByRole('link', { name: /^Продолжить: заявка/ })).toBeVisible()
    await create.click()
    await expect(page.getByRole('heading', { name: 'Выберите кредит', exact: true })).toBeVisible()
    expect(state.application.status).toBe(status)
  })
}
