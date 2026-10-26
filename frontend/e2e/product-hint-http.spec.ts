import { catalogFixture, policyFixture } from './fixtures/catalog'
import { expect, test, type Page } from '@playwright/test'

const newId = '3f0f5d68-5a1f-4b3c-8d0e-6b3e1c1a9a11'

async function setup(page: Page, recommend: () => { status: number; json: unknown }) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.endsWith('/client/application-identity')) return route.fulfill({ json: { id: newId } })
    if (path.endsWith('/recommend')) return route.fulfill(recommend())
    if (path.endsWith('/client/applications')) return route.fulfill({ json: [] })
    if (path.endsWith(`/applications/${newId}`)) return route.fulfill({ status: 404, json: { code: 'not_found', message: 'Заявка не найдена.' } })
    return route.fulfill({ status: 404, json: { message: 'Unexpected: ' + path } })
  })
  await page.goto('/client/new')
}

test('B17: подсказка по описанию отмечает продукт, но не выбирает его; описание переносится в заявку', async ({ page }) => {
  await setup(page, () => ({ status: 200, json: { productCode: 'equipment', confidence: 0.86, reason: 'Цель — покупка оборудования', source: 'stub' } }))
  await page.getByLabel('Опишите цель').fill('Печь для пекарни')
  await page.getByRole('button', { name: 'Подобрать продукт' }).click()
  await expect(page.getByText(/Подходит: Кредит на оборудование/)).toBeVisible()
  await expect(page.getByText('Подходит под описание')).toHaveCount(1)
  await expect(page.getByTestId('hint-source')).toHaveText('Подобрано по ключевым словам в описании.')
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0) // без подтверждения продукт не выбран
  await page.getByTestId('product-card').filter({ hasText: 'Кредит на оборудование' }).click()
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await expect(page).toHaveURL(/product=equipment&what=%D0%9F%D0%B5%D1%87%D1%8C/)
})

test('B17: недоступный сервис подсказки показывает ошибку и не подменяется ответом; ручной выбор работает', async ({ page }) => {
  await setup(page, () => ({ status: 503, json: { code: 'ml_unavailable', message: 'Сервис подбора недоступен' } }))
  await page.getByLabel('Опишите цель').fill('Печь для пекарни')
  await page.getByRole('button', { name: 'Подобрать продукт' }).click()
  await expect(page.getByText('Сервис подбора недоступен')).toBeVisible()
  await expect(page.getByText('Подходит под описание')).toHaveCount(0)
  await page.getByTestId('product-card').filter({ hasText: 'Экспресс-кредит' }).click()
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await expect(page).toHaveURL(/product=express/)
})

test('B17: источник «ai» показывается текстом', async ({ page }) => {
  await setup(page, () => ({ status: 200, json: { productCode: 'equipment', confidence: 0.9, reason: 'Покупка транспорта для бизнеса', source: 'ai' } }))
  await page.getByLabel('Опишите цель').fill('машину купить')
  await page.getByRole('button', { name: 'Подобрать продукт' }).click()
  await expect(page.getByTestId('hint-source')).toHaveText('Подобрано ИИ-помощником по вашему описанию.')
})
