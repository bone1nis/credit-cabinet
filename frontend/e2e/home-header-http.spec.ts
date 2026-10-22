import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test, type Page } from '@playwright/test'

const at = '2026-10-22T03:00:00Z'
const base = responsiveApplication()
const offer = { amount: 2200000, term: 24, reason: 'dti' as const, comment: 'x', validUntil: '2026-10-29T00:00:00Z', rate: 0.21, rateBasis: [], pricingVersion: 't' }
const needsAction = { ...base, status: 'counter_offer' as const, submittedAt: at, ownership: 'client' as const, offer }

async function mock(page: Page, client: unknown[]) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/bank/applications')) return route.fulfill({ json: [] })
    return route.fulfill({ json: client })
  })
}

test('шапка: название и знак продукта, компания и роль; нет лишней навигации; вкладка называется по продукту', async ({ page }) => {
  await mock(page, [])
  await page.goto('/client')
  await expect(page).toHaveTitle('Альфа.Навигатор')
  const header = page.getByRole('banner')
  await expect(header.getByRole('link', { name: /Альфа.Навигатор/ })).toBeVisible()
  await expect(header).toContainText('Кабинет предпринимателя')
  await expect(header).toContainText('ООО «Пекарня Восход»')
  await expect(header).toContainText('Соколова Анна, генеральный директор')
  await expect(page.getByRole('navigation', { name: 'Разделы' })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Сотрудник банка' }).click()
  await expect(header).toContainText('Рабочее место сотрудника банка')
  await expect(header).toContainText('Котова Мария')
})

test('демо-переключатель вынесен из шапки продукта в отдельную панель, помечена как демо', async ({ page }) => {
  await mock(page, [])
  await page.goto('/client')
  const demo = page.getByRole('region', { name: 'Демонстрационная панель' })
  await expect(demo).toContainText('Демо')
  await expect(demo.getByRole('tab', { name: 'Клиент' })).toBeVisible()
  await expect(page.getByRole('banner').getByRole('tab')).toHaveCount(0)
})

test('главная без заявок: ценность и четыре шага видны сразу, одно главное действие', async ({ page }) => {
  await mock(page, [])
  await page.goto('/client')
  await expect(page.getByRole('heading', { name: 'Заявок пока нет' })).toBeVisible()
  const how = page.getByRole('region', { name: 'Как работает Альфа.Навигатор' })
  await expect(how.getByRole('listitem')).toHaveCount(4)
  await expect(how).toContainText('Проверяем заявку')
  await expect(how).toContainText('Объясняем ограничения')
  await expect(how).toContainText('Предлагаем допустимые пути')
  await expect(how).toContainText('Продолжаем с банком')
  await expect(how).toContainText('Проверенные варианты суммы и срока') // в пустом состоянии — с пояснениями
  await expect(page.getByRole('link', { name: 'Подать заявку', exact: true })).toHaveCount(1)
})

test('главная с заявками: схема в одну строку, заявка с действием клиента выделена и в плашке, и в списке', async ({ page }) => {
  await mock(page, [needsAction])
  await page.goto('/client')
  const how = page.getByRole('region', { name: 'Как работает Альфа.Навигатор' })
  await expect(how).toBeVisible()
  await expect(how).not.toContainText('Проверенные варианты суммы и срока') // компактный вид без пояснений
  await expect(page.getByText(/Банк предложил другие условия по заявке/)).toBeVisible()
  await expect(page.getByTestId('application-row').first()).toHaveAttribute('data-attention', '')
  await expect(page.getByRole('link', { name: 'Подать заявку', exact: true })).toHaveCount(1)
})

test('мобильная ширина 390: шапка в одну строку, без горизонтальной прокрутки', async ({ page }) => {
  await mock(page, [needsAction])
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/client')
  await expect(page.getByTestId('application-row').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
  const box = await page.getByRole('banner').boundingBox()
  expect(box!.height).toBeLessThan(70)
})
