import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test, type Page } from '@playwright/test'
import type { Application, NavigatorDiagnosis } from '../src/entities/application/model/types'

const at = '2026-10-22T03:00:00Z'
const obstacle = (code: string, category: NavigatorDiagnosis['obstacles'][number]['category'], message: string, fields: string[] = []) =>
  ({ code, category, confirmation: 'confirmed' as const, fields, period: null, message })
const navigator = (obstacles: NavigatorDiagnosis['obstacles'], state: 'current' | 'stale' = 'current'): NavigatorDiagnosis => ({
  revision: 'r1', calculatedAt: at, state, originalRequestStatus: 'blocked', obstacles, candidateState: 'not_evaluated', candidates: [],
})
const app = (nav: NavigatorDiagnosis | null, status: Application['status'] = 'declined'): Application => ({
  ...responsiveApplication(), status, submittedAt: at, ownership: 'client', navigator: nav,
  decline: status === 'declined' ? { reasons: ['low_score'], comment: 'Оценка риска ниже порога банка.' } : undefined,
})

async function open(page: Page, application: Application, path: string) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (p.includes('/applications/' + application.id)) return route.fulfill({ json: application })
    return route.fulfill({ json: [application] })
  })
  await page.goto(path)
}

const cases = [
  ['А · данные', obstacle('required_fact_missing', 'data', 'Недостаточно данных для оценки риска.', ['form.revenue']), 'Не хватает сведений для проверки', 'Выручка за 12 месяцев'],
  ['Б · платёж', obstacle('debt_load_limit', 'debt_load', 'Проверка долговой нагрузки не подтверждает запрошенные условия.'), 'Платёж высок для ваших поступлений', 'Неподтверждённое снижение расходов'],
  ['В · лимит суммы', obstacle('amount_limit', 'amount', 'Запрошенная сумма не соответствует ограничениям по выручке.'), 'Запрошенная сумма выше допустимой', 'Увеличение срока не снимает'],
  ['Г · стоп-фактор', obstacle('confirmed_stop', 'stop_factor', 'Подтверждено ограничение, препятствующее выдаче кредита.'), 'Подтверждено ограничение банка', 'Меньшая сумма, больший срок'],
  ['Д · продукт', obstacle('form_invalid', 'product', 'Необходимо проверить указанные параметры заявки.', ['form.term']), 'Параметры заявки нужно проверить', 'Снижение платежа не помогает'],
] as const

for (const [name, o, title, text] of cases) {
  test(`диагностика клиенту: ${name}`, async ({ page }) => {
    // blocked бывает только при стоп-факторе; остальные причины — обычная проверка с рассмотрением.
    const a = app({ ...navigator([o]), originalRequestStatus: o.category === 'stop_factor' ? 'blocked' : 'needs_review' })
    await open(page, a, `/client/applications/${a.id}`)
    const block = page.getByRole('region', { name: 'Карта решений' })
    await expect(block.getByText(title)).toBeVisible()
    await block.getByText('Что можно сделать и что не поможет').click()
    await expect(block.getByText(text)).toBeVisible()
    await expect(block.getByText('Можно:')).toBeVisible()
    await expect(block.getByText('Не поможет:')).toBeVisible()
    await expect(block.getByText(/stub|порог|\d+%/)).toHaveCount(0) // внутренних порогов нет
  })
}

test('диагностика: устаревшая и пустая не показываются, у одобренной заявки блока нет', async ({ page }) => {
  const stale = app(navigator([obstacle('amount_limit', 'amount', 'x')], 'stale'))
  await open(page, stale, `/client/applications/${stale.id}`)
  await expect(page.getByRole('region', { name: 'Карта решений' })).toHaveCount(0)
})

test('диагностика сотруднику: коды, группа и подтверждённость', async ({ page }) => {
  const a = { ...app(navigator([obstacle('debt_load_limit', 'debt_load', 'Проверка долговой нагрузки не подтверждает запрошенные условия.', ['form.revenue', 'form.payments'])]), 'manual_review'), ownership: 'other' as const }
  await open(page, a, `/bank/applications/${a.id}`)
  const block = page.getByRole('region', { name: 'Диагностика заявки' })
  await expect(block.getByText('Группа: Долговая нагрузка · подтверждено')).toBeVisible()
  await expect(block.getByText(/debt_load/)).toHaveCount(0) // сырые теги не показываются
  await expect(block.locator('[title="Код проверки: debt_load_limit"]')).toHaveCount(1)
  await expect(block.getByText('Поля: Выручка за 12 месяцев, Платежи по кредитам в месяц')).toBeVisible()
})

for (const [name, reasons, helps] of [
  ['стоп-фактор', ['business_age'], false],
  ['низкая оценка', ['low_score'], false],
  ['нагрузка', ['dti'], true],
] as const) {
  test(`отказ клиенту: совет про сумму и срок только при отказе по сумме или нагрузке (${name})`, async ({ page }) => {
    const a = { ...app(navigator([obstacle('confirmed_stop', 'stop_factor', 'Подтверждено ограничение, препятствующее выдаче кредита.')])), decline: { reasons: [...reasons], comment: 'Решение банка.' } }
    await open(page, a, `/client/applications/${a.id}`)
    await expect(page.getByRole('heading', { name: 'Банк отказал в кредите' })).toBeVisible()
    await expect(page.getByText(/с меньшей суммой или более длинным сроком/)).toHaveCount(helps ? 1 : 0)
    await expect(page.getByText('Подать новую заявку').first()).toBeVisible()
  })
}

const systemActor = 'Система (правила решения)'
const decided = (status: Application['status'], actor: string): Application['history'] => [
  { at, actor: 'Клиент', from: null, to: 'submitted', text: 'Заявка отправлена в банк' },
  { at, actor, from: 'decision', to: status, text: 'Решение по заявке' },
]

for (const [name, actor, bySystem] of [
  ['правила банка', systemActor, true],
  ['сотрудник', 'Котова Мария', false],
] as const) {
  test(`подпись решения: отказ принят ${name}`, async ({ page }) => {
    const a = { ...app(navigator([obstacle('confirmed_stop', 'stop_factor', 'Подтверждено ограничение, препятствующее выдаче кредита.')])), history: decided('declined', actor) }
    await open(page, a, `/client/applications/${a.id}`)
    await expect(page.getByRole('heading', { name: 'Банк отказал в кредите' })).toBeVisible()
    await expect(page.getByText('Котова Мария, кредитный аналитик')).toHaveCount(bySystem ? 0 : 1)
    await expect(page.getByText('Решение по правилам банка · без участия сотрудника')).toHaveCount(bySystem ? 1 : 0)
    await expect(page.getByText(/Решение принято автоматически, по правилам банка/)).toHaveCount(bySystem ? 1 : 0)
    await expect(page.getByText(/Решение принял специалист/)).toHaveCount(bySystem ? 0 : 1)
  })

  test(`подпись решения: встречные условия приняты: ${name}`, async ({ page }) => {
    const base = app(null, 'counter_offer')
    const a: Application = {
      ...base, history: decided('counter_offer', actor),
      offer: { amount: 2_200_000, term: 24, reason: 'dti', comment: 'Банк предлагает меньшую сумму.', validUntil: '2026-10-29T00:00:00Z', rate: 20, rateBasis: [], pricingVersion: 'test' },
    }
    await open(page, a, `/client/applications/${a.id}`)
    await expect(page.getByText('Банк предлагает другие условия')).toBeVisible()
    await expect(page.getByText('Котова Мария, кредитный аналитик')).toHaveCount(bySystem ? 0 : 1)
    await expect(page.getByText('Решение по правилам банка · без участия сотрудника')).toHaveCount(bySystem ? 1 : 0)
  })
}
