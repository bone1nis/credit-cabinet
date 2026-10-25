import AxeBuilder from '@axe-core/playwright'
import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test, type Page } from '@playwright/test'
import type { Application } from '../src/entities/application/model/types'

const base = responsiveApplication()
const served: Application = { ...base, status: 'manual_review', submittedAt: '2026-10-22T03:00:00Z' }

async function mock(page: Page) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/bank/applications')) return route.fulfill({ json: [{ ...served, ownership: 'other' }] })
    if (p.endsWith('/client/applications')) return route.fulfill({ json: [served] })
    if (p.includes('/applications/' + base.id)) return route.fulfill({ json: served })
    return route.fulfill({ status: 404, json: { message: 'x' } })
  })
}

/** Запуск сценария C, привязанный к заявке: имитирует состояние после отправки заявки (sessionStorage — как у приложения). */
const seedRun = (page: Page, done: string[] = []) =>
  page.addInitScript(([id, doneSteps]) => {
    window.sessionStorage.setItem('demo-run', JSON.stringify({
      state: { companyInn: '7701234567', role: 'client', run: { scenarioId: 'alternatives', companyInn: '7701234567', role: 'client', startedAt: '2026-10-22T00:00:00Z', applicationId: id, done: doneSteps, collapsed: false, prefill: true } },
      version: 0,
    }))
  }, [base.id, done] as const)

test('лендинг: ценность, переход в демо и сценарии', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('понятный путь к кредиту')
  await expect(page.getByRole('heading', { name: 'Демо-сценарии' })).toBeVisible()
  await page.getByRole('link', { name: 'Посмотреть сценарии' }).click()
  await page.getByRole('tab', { name: 'Проверенный вариант' }).click()
  await expect(page.getByText('Проходит все правила')).toBeVisible()
  await page.getByRole('link', { name: 'Попробовать демо' }).first().click()
  await expect(page).toHaveURL(/\/demo$/)
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(result.violations.map(v => v.id)).toEqual([])
})

test('меню ведёт во все разделы и не дублирует их', async ({ page }) => {
  await mock(page)
  await page.goto('/demo')
  const nav = page.getByRole('navigation', { name: 'Разделы продукта' })
  await nav.getByRole('link', { name: 'Кабинет сотрудника' }).click()
  await expect(page).toHaveURL(/\/bank$/)
  await page.getByRole('navigation', { name: 'Разделы продукта' }).getByRole('link', { name: 'Кабинет клиента' }).click()
  await expect(page).toHaveURL(/\/client$/)
  await page.getByRole('navigation', { name: 'Разделы продукта' }).getByRole('link', { name: 'Главная' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('запуск сценария открывает кабинет и плавающий помощник', async ({ page }) => {
  await mock(page)
  await page.goto('/demo')
  await page.getByRole('button', { name: /Пекарня Восход/ }).first().click()
  await page.getByRole('button', { name: /Запустить сценарий C/ }).click()
  await expect(page).toHaveURL(/\/client\/new$/)
  const guide = page.getByRole('region', { name: 'Помощник сценария' })
  await expect(guide.getByText('Альтернативные условия')).toBeVisible()
  await expect(guide.getByText('Шаг 1 из 8')).toBeVisible()
  // Предвыбранный продукт сценария отмечен.
  await expect(page.getByText('Для сценария')).toBeVisible()
})

test('помощник отмечает шаги по состоянию заявки, сохраняет их после перезагрузки и сворачивается', async ({ page }) => {
  await mock(page)
  await seedRun(page)
  await page.goto(`/client/applications/${base.id}`)
  const guide = page.getByRole('region', { name: 'Помощник сценария' })
  // Заявка на ручной проверке: выбор продукта, отправка и решение засчитаны сами, ждём выбор варианта.
  await expect(guide.getByText('Шаг 4 из 8')).toBeVisible()
  await expect(guide.getByRole('listitem').filter({ hasText: 'Выберите вариант' })).toHaveAttribute('aria-current', 'step')
  await page.reload()
  await expect(guide.getByText('Шаг 4 из 8')).toBeVisible()
  await expect(guide.getByRole('progressbar', { name: 'Прогресс сценария' })).toHaveAttribute('aria-valuenow', '38')

  await guide.getByRole('button', { name: 'Свернуть' }).click()
  const pill = page.getByRole('button', { name: /Сценарий C/ })
  await expect(pill).toContainText('Шаг 4 из 8')
  await pill.click()
  await expect(guide.getByText('Выберите вариант').first()).toBeVisible()
})

test('шаги другой роли требуют переключения, прогресс сохраняется при смене роли', async ({ page }) => {
  await mock(page)
  await seedRun(page, ['product', 'submit', 'decision', 'pick'])
  await page.goto(`/client/applications/${base.id}`)
  const guide = page.getByRole('region', { name: 'Помощник сценария' })
  await expect(guide.getByText('Вы сейчас: Клиент')).toBeVisible()
  await guide.getByRole('link', { name: 'Переключиться: Сотрудник банка' }).click()
  await expect(page).toHaveURL(/\/bank$/)
  await expect(guide.getByText('Вы сейчас: Сотрудник банка')).toBeVisible()
  await expect(guide.getByText('Шаг 5 из 8')).toBeVisible()
})

test('«Начать заново» сбрасывает отметки шагов', async ({ page }) => {
  await mock(page)
  await seedRun(page, ['product', 'submit', 'decision', 'pick'])
  await page.goto(`/client/applications/${base.id}`)
  const guide = page.getByRole('region', { name: 'Помощник сценария' })
  await guide.getByRole('button', { name: 'Начать заново' }).click()
  await expect(page).toHaveURL(/\/client\/new$/)
  await expect(guide.getByText('Шаг 1 из 8')).toBeVisible()
})

test('доступность: экран сценариев и кабинет с открытым помощником', async ({ page }) => {
  await mock(page)
  await seedRun(page)
  for (const url of ['/demo', '/client']) {
    await page.goto(url)
    await page.waitForTimeout(500)
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(result.violations.map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`), url).toEqual([])
  }
})
