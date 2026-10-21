import { catalogFixture, policyFixture } from './catalog'
import type { Page } from '@playwright/test'
import type { Application } from '../../src/entities/application/model/types'

export const applicationId = '793ecb7d-639f-4df4-96cc-9aa22596ab09'
const at = '2026-10-21T00:00:00Z'
export const longFileName = 'Выписка_по_расчетному_счету_ООО_Пекарня_Восход_за_полный_2025_год.pdf'
export function responsiveApplication(): Application {
  return {
    id: applicationId, number: 'КЗ-2026-10507', ownership: 'client', product: 'equipment', status: 'draft', version: 1,
    step: 1, maxStep: 5, createdAt: at, updatedAt: at, history: [], operationIds: [], documents: {},
    form: {
      amount: 4500000, term: 36, purpose: 'Покупка нового оборудования', what: 'Печь и тестомес для второго цеха', inn: '7701234567',
      company: { source: 'registry', name: 'ООО «Пекарня Восход»', inn: '7701234567', ogrn: '1217700123456', director: 'Соколова Анна Викторовна', registeredAt: '15.03.2021', okved: '10.71 — Производство хлеба', address: 'г. Москва, ул. Примерная, д. 1' },
      contactName: 'Соколова Анна Викторовна', position: 'Генеральный директор', phone: '+7 916 555-23-41',
      revenue: 18000000, expenses: 12600000, debt: 800000, payments: 45000, consent: true, fromStatement: {},
    },
  }
}
export async function setupResponsiveApi(page: Page) {
  const application = responsiveApplication()
  let empty = true
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (path.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 'responsive-test-token' } })
    if (path.endsWith('/operations')) return route.fulfill({ json: { id: 'responsive-server-operation' } })
    if (path.endsWith('/client/applications')) return route.fulfill({ json: empty ? [] : [application] })
    if (path.endsWith('/bank/applications')) return route.fulfill({ json: [application] })
    if (path.endsWith(`/applications/${applicationId}`)) return route.fulfill({ json: application })
    if (path.endsWith('/files')) return route.fulfill({ json: { id: '82f4bb43-9ea3-4376-9005-b7daf7747625', name: longFileName, size: 100, mimeType: 'application/pdf', uploadedAt: at, origin: 'application' } })
    if (path.endsWith('/extract-statement')) return route.fulfill({ json: {
      source: 'model', model: 'synthetic-layout-fixture', periodFrom: '2025-01-01', periodTo: '2025-12-31', warnings: [],
      fields: {
        revenue: { value: 23000000, evidence: 'Поступления от покупателей за 12 месяцев: 23 000 000 рублей.', page: 1, confidence: null },
        expenses: { value: null, evidence: null, page: null, confidence: null },
        payments: { value: 0, evidence: 'Платежей по кредитам за период нет.', page: 2, confidence: null },
      },
    } })
    return route.fulfill({ status: 404, json: { message: 'Unexpected responsive test request: ' + path } })
  })
  return { application, showApplication: () => { empty = false } }
}
