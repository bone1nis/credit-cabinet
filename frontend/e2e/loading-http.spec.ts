import { expect, test } from '@playwright/test'
import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'
import { catalogFixture } from './fixtures/catalog'

for (const width of [320, 1440]) {
  test(`загрузка каталога, списка и карточки: скелетоны и отсутствие переполнения ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const state = await setupResponsiveApi(page)
    let release = () => {}
    const gate = new Promise<void>(resolve => { release = resolve })
    await page.route('**/api/products', async route => { await gate; await route.fulfill({ json: catalogFixture }) })
    await page.goto('/client/new')
    const opening = page.getByRole('status', { name: 'Открываем кабинет', exact: true })
    await expect(opening).toBeVisible()
    await expect(page.getByRole('radiogroup', { name: 'Продукт' })).toHaveCount(0)
    await expect(opening).toHaveAttribute('aria-busy', 'true')
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const visibleBone = opening.locator('[aria-hidden="true"] > .loading-skeleton__heading > div').first()
    expect(await visibleBone.evaluate(el => getComputedStyle(el, '::before').display)).not.toBe('none')
    const animations = await opening.evaluate(el => [...el.querySelectorAll('*')].map(child => getComputedStyle(child).animationName))
    expect(animations.every(name => name === 'none')).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('catalog-loading.png'), fullPage: true })
    release()
    await expect(page.getByRole('radiogroup', { name: 'Продукт' })).toBeVisible()
    await expect(opening).toHaveCount(0)

    let releaseList = () => {}
    const listGate = new Promise<void>(resolve => { releaseList = resolve })
    await page.route('**/api/client/applications', async route => { await listGate; await route.fulfill({ json: [] }) })
    await page.goto('/client')
    const list = page.getByRole('status', { name: 'Загружаем заявки', exact: true })
    await expect(list).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Заявок пока нет' })).toHaveCount(0)
    releaseList()
    await expect(page.getByRole('heading', { name: 'Заявок пока нет' })).toBeVisible()
    await expect(list).toHaveCount(0)

    state.application.status = 'manual_review'
    await page.route('**/api/bank/applications', route => route.fulfill({ json: [] }))
    let releaseCard = () => {}
    const cardGate = new Promise<void>(resolve => { releaseCard = resolve })
    await page.route(`**/api/applications/${applicationId}`, async route => { await cardGate; await route.fulfill({ json: state.application }) })
    await page.goto(`/bank/applications/${applicationId}`)
    const card = page.getByRole('status', { name: 'Загружаем заявку', exact: true })
    await expect(card).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: testInfo.outputPath('application-loading.png'), fullPage: true })
    releaseCard()
    await expect(page.getByRole('button', { name: 'Предложить другие условия' })).toBeVisible()
    await expect(card).toHaveCount(0)
  })
}

test('ошибка очереди убирает загрузку и не выдаётся за пустой список; повтор работает', async ({ page }) => {
  await setupResponsiveApi(page)
  let down = true
  await page.route('**/api/bank/applications', route => route.fulfill(down
    ? { status: 503, json: { message: 'Очередь временно недоступна' } }
    : { json: [] }))
  await page.goto('/bank')
  await expect(page.getByText('Очередь временно недоступна')).toBeVisible()
  await expect(page.getByRole('status', { name: 'Загружаем очередь', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Заявок не найдено' })).toHaveCount(0)
  down = false
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Заявок не найдено' })).toBeVisible()
})

test('ошибка данных для новой заявки не оставляет бесконечный скелетон', async ({ page }) => {
  await setupResponsiveApi(page)
  let down = true
  await page.route(`**/api/applications/${applicationId}`, route => route.fulfill({ status: 404, json: { message: 'Заявка не найдена' } }))
  await page.route('**/api/client/applications', route => route.fulfill(down
    ? { status: 503, json: { message: 'Не удалось получить данные клиента' } }
    : { json: [] }))
  await page.goto(`/client/applications/${applicationId}/edit?product=equipment`)
  await expect(page.getByText('Не удалось получить данные клиента')).toBeVisible()
  await expect(page.getByRole('status', { name: 'Загружаем заявку', exact: true })).toHaveCount(0)
  down = false
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByLabel('Сумма кредита', { exact: true })).toBeVisible()
})
