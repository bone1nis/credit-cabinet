import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test } from '@playwright/test'
import type { Application } from '../src/entities/application/model/types'

const at = '2026-10-21T00:00:00Z'
const real = { id: 'a1111111-1111-4111-8111-111111111111', name: 'statement.pdf', size: 59653, mimeType: 'application/pdf', uploadedAt: at, origin: 'application' as const }
const demo = { id: 'b2222222-2222-4222-8222-222222222222', name: 'invoice.pdf', size: 100000, mimeType: 'application/pdf', uploadedAt: at, origin: 'application' as const, demo: true }
const application: Application = { ...responsiveApplication(), status: 'manual_review', submittedAt: at, step: 5, maxStep: 5, documents: { statement: real, invoice: demo } }

test.beforeEach(async ({ page }) => {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (path.endsWith(`/files/${real.id}/download-url`)) return route.fulfill({ json: { url: '/api/files/content-stub' } })
    if (path.endsWith('/files/content-stub')) return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4 stub' })
    if (path.endsWith('/bank/applications')) return route.fulfill({ json: [application] })
    if (path.endsWith(`/applications/${application.id}`)) return route.fulfill({ json: application })
    return route.fulfill({ status: 404, json: { message: 'Unexpected: ' + path } })
  })
})

test('B09: клиент видит документы отправленной заявки; настоящий файл открывается, демо-имя без пустой кнопки', async ({ page }) => {
  await page.goto(`/client/applications/${application.id}`)
  const docs = page.getByRole('region', { name: 'Документы заявки' })
  await expect(docs.getByText('statement.pdf')).toBeVisible()
  await expect(docs.getByText(/демонстрационное имя, файл не загружался/)).toBeVisible()
  await expect(docs.getByRole('button', { name: /Скачать/ })).toHaveCount(1)
  const popup = page.waitForEvent('popup')
  await docs.getByRole('button', { name: 'Скачать: statement.pdf' }).click()
  expect((await popup).url()).toContain('/api/files/content-stub')
})

test('B09: сотрудник банка скачивает приложенный файл', async ({ page }) => {
  await page.goto(`/bank/applications/${application.id}`)
  const docs = page.getByRole('region', { name: 'Документы' })
  await expect(docs.getByRole('button', { name: /Скачать/ })).toHaveCount(1)
  const popup = page.waitForEvent('popup')
  await docs.getByRole('button', { name: 'Скачать: statement.pdf' }).click()
  expect((await popup).url()).toContain('/api/files/content-stub')
})
