import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test } from '@playwright/test'
import type { Application } from '../src/entities/application/model/types'

const reason = 'Отказ: долговая нагрузка превышает допустимый порог, а подтверждённая выручка за последние двенадцать месяцев не покрывает платёж по запрошенной сумме даже на максимальный срок. '.repeat(2)
const base = responsiveApplication()
const items: Application[] = [
  { ...base, id: '11111111-1111-4111-8111-111111111111', status: 'manual_review', submittedAt: '2026-10-21T09:05:00Z', ownership: 'other' },
  {
    ...base, id: '22222222-2222-4222-8222-222222222222', number: 'КЗ-2026-10508', status: 'declined', ownership: 'other',
    submittedAt: '2026-10-20T14:40:00Z', decline: { reasons: [], comment: reason },
    form: { ...base.form, contactName: 'Петров Пётр Петрович', company: { ...base.form.company!, name: 'ООО «Очень длинное название производственной компании по выпуску хлебобулочных изделий»' } },
  },
]

test.beforeEach(async ({ page }) => {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.endsWith('/bank/applications')) return route.fulfill({ json: items })
    return route.fulfill({ status: 404, json: { message: 'Unexpected: ' + path } })
  })
})

for (const width of [1280, 1440]) {
  test(`B06: очередь ${width}px — слова целые, кнопка и дата в одну строку, причина ограничена`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/bank')
    const table = page.getByRole('table', { name: 'Заявки' })
    await expect(table.getByRole('link', { name: /Открыть заявку КЗ-2026-10508/ })).toBeVisible()
    const heights = await page.evaluate(() => {
      const h = (el: Element | null) => el?.getBoundingClientRect().height ?? 0
      const row = document.querySelectorAll('[data-test-id="queue-grid"] tbody tr')[1]
      return {
        button: h(row.querySelector('td:nth-child(7) a, td:nth-child(7) button')),
        date: h(row.querySelector('td:nth-child(5) .nowrap')),
        note: h(row.querySelector('[data-test-id="queue-note"]')),
        row: h(row),
      }
    })
    expect(heights.button).toBeLessThanOrEqual(48)
    expect(heights.date).toBeLessThanOrEqual(24)
    expect(heights.note).toBeLessThanOrEqual(48) // не более двух строк вместо абзаца причины
    expect(heights.row).toBeLessThan(200)
  })
}

test('B05: поиск по номеру, ФИО и компании работает вместе со статусным фильтром', async ({ page }) => {
  await page.goto('/bank')
  const search = page.getByPlaceholder('Номер, компания, ИНН, ФИО')
  const rows = page.getByRole('table', { name: 'Заявки' }).locator('tbody tr')
  await expect(rows).toHaveCount(2)
  await search.fill('петров пётр')
  await expect(rows).toHaveCount(1)
  await search.fill('10508')
  await expect(rows).toHaveCount(1)
  await search.fill('очень длинное')
  await expect(rows).toHaveCount(1)
  await page.getByRole('tab', { name: /Ручная проверка/ }).click()
  await expect(page.getByText(/ничего нет/)).toBeVisible()
  await search.fill('')
  await expect(rows).toHaveCount(1)
})

test('B06: очередь при масштабе 125% (окно 1024px) — страница без горизонтальной прокрутки, строка доступна с клавиатуры', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/bank')
  const link = page.getByRole('link', { name: /Открыть заявку КЗ-2026-10508/ })
  await expect(link).toBeVisible()
  // прокручивается таблица, а не вся страница
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  // Tab доходит до ссылки строки, фокус виден, Enter открывает заявку
  await page.getByPlaceholder('Номер, компания, ИНН, ФИО').focus()
  for (let i = 0; i < 20 && !(await link.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(link).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/bank\/applications\/22222222-2222-4222-8222-222222222222/)
})

test('Б2: во вкладке «Все» сначала заявки, требующие решения, затем по дате поступления (новые выше)', async ({ page }) => {
  const newer = { ...base, id: '33333333-3333-4333-8333-333333333333', number: 'КЗ-2026-10600', status: 'approved' as const, ownership: 'other' as const, submittedAt: '2026-10-22T12:00:00Z' }
  const responded = { ...base, id: '44444444-4444-4444-8444-444444444444', number: 'КЗ-2026-10601', status: 'manual_review' as const, clientResponded: true, ownership: 'other' as const, submittedAt: '2026-10-19T08:00:00Z' }
  await page.route('**/api/bank/applications', route => route.fulfill({ json: [items[1], newer, items[0], responded] }))
  await page.goto('/bank')
  const numbers = page.getByRole('table', { name: 'Заявки' }).locator('tbody tr td:first-child')
  await expect(numbers).toHaveText(['КЗ-2026-10507', 'КЗ-2026-10601', 'КЗ-2026-10600', 'КЗ-2026-10508'])
  // Номер — ссылка на заявку; главная (чёрная) кнопка — только у строк, требующих решения.
  await expect(page.getByRole('table', { name: 'Заявки' }).getByRole('link', { name: 'КЗ-2026-10600', exact: true })).toHaveAttribute('href', `/bank/applications/${newer.id}`)
})

test('метка «ждёт N ч» у ручной проверки: цвет по времени, внутри «Требует решения» — от самых старых', async ({ page }) => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
  const waiting = (id: string, number: string, hours: number) => ({
    ...base, id, number, status: 'manual_review' as const, ownership: 'other' as const, submittedAt: hoursAgo(hours + 1),
    history: [{ at: hoursAgo(hours), actor: 'Система (правила решения)', from: 'decision' as const, to: 'manual_review' as const, text: 'Передано специалисту' }],
  })
  const rows = [waiting('55555555-5555-4555-8555-555555555555', 'КЗ-2026-10701', 2), waiting('66666666-6666-4666-8666-666666666666', 'КЗ-2026-10702', 30),
    waiting('77777777-7777-4777-8777-777777777777', 'КЗ-2026-10703', 6)]
  await page.route('**/api/bank/applications', route => route.fulfill({ json: rows }))
  await page.goto('/bank')
  const table = page.getByRole('table', { name: 'Заявки' })
  await expect(table.locator('tbody tr td:first-child')).toHaveText(['КЗ-2026-10702', 'КЗ-2026-10703', 'КЗ-2026-10701'])
  const labels = table.locator('[data-test-id="queue-waiting"]')
  await expect(labels).toHaveText(['ждёт 1 дн. 6 ч', 'ждёт 6 ч', 'ждёт 2 ч'])
  await expect(labels.nth(0)).toHaveClass(/cabinet-status-red/)
  await expect(labels.nth(1)).toHaveClass(/cabinet-status-orange/)
  await expect(labels.nth(2)).toHaveClass(/cabinet-status-grey/)
})
