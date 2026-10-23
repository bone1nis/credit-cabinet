import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test, type Page } from '@playwright/test'

// Анимации появления тела шага и новой отметки шага: есть при обычной настройке, отключены при prefers-reduced-motion.
async function openForm(page: Page) {
  const base = responsiveApplication()
  const app = { ...base, step: 1, maxStep: 5 }
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.endsWith('/what-if')) return route.fulfill({ status: 503, json: { message: 'нет расчёта' } })
    if (path.includes('/applications/' + base.id)) return route.fulfill({ json: app })
    return route.fulfill({ json: [app] })
  })
  await page.goto(`/client/applications/${base.id}/edit?step=1`)
  const steps = page.getByRole('navigation', { name: 'Шаги заявки' })
  // Переход на шаг 2: у шага 1 номер сменяется отметкой «заполнен» — новый элемент индикатора.
  await steps.getByRole('button', { name: /Компания/ }).click()
  await expect(page.getByRole('heading', { name: 'Компания', level: 2 })).toBeVisible()
  const firstMark = steps.getByRole('button', { name: /Параметры.*заполнен$/ }).locator("[class*='steps__option'] > *")
  const body = page.locator('.client-form__stepBody')
  return {
    bodyAnimation: () => body.evaluate((el) => getComputedStyle(el).animationName),
    markAnimation: () => firstMark.evaluate((el) => getComputedStyle(el).animationName),
  }
}

test.describe('движение включено', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })
  test('тело шага и новая отметка шага появляются с анимацией', async ({ page }) => {
    const { bodyAnimation, markAnimation } = await openForm(page)
    expect(await bodyAnimation()).toBe('cabinet-enter')
    expect(await markAnimation()).toBe('client-form__mark-in')
  })
})

test.describe('уменьшенное движение', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('анимаций нет', async ({ page }) => {
    const { bodyAnimation, markAnimation } = await openForm(page)
    expect(await bodyAnimation()).toBe('none')
    expect(await markAnimation()).toBe('none')
  })
})
