import { catalogFixture, policyFixture } from './fixtures/catalog'
import { responsiveApplication } from './fixtures/responsive-cabinet'
import { expect, test, type Page } from '@playwright/test'
import type { AiDraft, Application, Enrichment, NavigatorCandidate, NavigatorDiagnosis } from '../src/entities/application/model/types'

const at = '2026-10-22T03:00:00Z'
const rows = [1, 2, 3].map((n) => ({ number: n, payment: 109258, principal: 100000, interest: 9258, balance: 1000 }))
const candidate = (kind: NavigatorCandidate['kind'], amount: number, term: number): NavigatorCandidate => ({
  candidateId: `r1:${kind}`, kind, amount, term, annualRate: 0.21, reviewMode: 'analyst', regularPayment: 109258, lastPayment: 109258,
  totalRepayment: 3933277, interestTotal: 1033277, mandatoryCosts: 0, netDisbursement: amount,
  coverage: { known: false, reason: 'Не указана стоимость покупки', purchaseCost: null, ownFunds: null, available: null, uncovered: null }, schedule: rows,
})
const obstacle = { code: 'debt_load_limit', category: 'debt_load' as const, confirmation: 'confirmed' as const, fields: ['form.revenue'], period: null, message: 'Нагрузка выше порога.' }
const nav = (response: NavigatorDiagnosis['response']): NavigatorDiagnosis => ({
  revision: 'r1', calculatedAt: at, state: 'current', originalRequestStatus: 'needs_review', obstacles: [obstacle], candidateState: 'complete',
  candidates: [candidate('lower_amount', 2900000, 36)], response,
})
const selected = { at, kind: 'select' as const, candidateId: 'r1:lower_amount', amount: 2900000, term: 36, reason: null, comment: 'Подходит, берём' }
const draft: AiDraft = {
  source: 'rules', model: '', recommendation: 'counter_offer', amount: 3600000, term: 48, offerReason: 'dti', documents: [], declineReasons: [],
  commentForClient: 'Текст черновика про нагрузку', rationale: ['Правило'], risks: [], verify: [], createdAt: at,
}
const enrichment = (creditHistory: Enrichment['creditHistory']): Enrichment => ({
  registry: { inn: '7701234567', name: 'ООО «Пекарня Восход»', status: 'active', registeredAt: '2021-03-15', director: 'Соколова А. В.', okved: '10.71', okvedName: 'Хлеб', address: 'г. Москва', fnsRevenue12m: 18000000 },
  creditHistory, at, source: 'stub',
})
const app = (over: Partial<Application>): Application => ({
  ...responsiveApplication(), status: 'manual_review', submittedAt: at, ownership: 'other', navigator: nav(selected), aiDraft: draft, ...over,
})

async function open(page: Page, a: Application, url: string, list: Application[] = [a]) {
  await page.route(/^http:\/\/localhost:\d+\/api\//, async route => {
    const p = new URL(route.request().url()).pathname
    if (p.endsWith('/products')) return route.fulfill({ json: catalogFixture })
    if (p.endsWith('/credit-policy')) return route.fulfill({ json: policyFixture })
    if (p.endsWith('/auth/login')) return route.fulfill({ json: { accessToken: 't' } })
    if (p.endsWith('/operations')) return route.fulfill({ json: { id: 'op' } })
    if (p.endsWith('/bank/applications')) return route.fulfill({ json: list })
    if (p.includes('/applications/' + a.id)) return route.fulfill({ json: a })
    return route.fulfill({ json: list })
  })
  await page.goto(url)
}

test('сотрудник: ответ клиента — заметный блок сверху; кнопка открывает диалог с выбранными клиентом условиями, комментарий пустой', async ({ page }) => {
  const a = app({})
  await open(page, a, `/bank/applications/${a.id}`)
  const block = page.getByRole('region', { name: 'Ответ клиента' })
  await expect(block).toContainText('Клиент выбрал проверенный вариант')
  await expect(block).toContainText(/2\D?900\D?000/)
  await expect(block).toContainText('Подходит, берём')
  await expect(block).toContainText('Ждёт вашего решения')
  await expect(block).toContainText('не принятие предложения')
  await block.getByRole('button', { name: 'Предложить выбранные клиентом условия' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Сумма', { exact: true })).toHaveValue(/2\D?900\D?000/)
  await expect(dialog.getByLabel('Срок, мес.', { exact: true })).toHaveValue('36')
  await expect(dialog.getByLabel('Комментарий для клиента')).toHaveValue('')
  // источники различаются явно, черновик не выдан за проверенный вариант
  await expect(dialog).toContainText('Выбор клиента · проверенный вариант Навигатора')
  await expect(dialog).toContainText('Рекомендация системы')
  await expect(dialog).toContainText('Не входит в проверенные варианты Навигатора')
  await dialog.getByRole('button', { name: 'Подставить' }).click()
  await expect(dialog.getByLabel('Сумма', { exact: true })).toHaveValue(/3\D?600\D?000/)
  await expect(dialog.getByLabel('Срок, мес.', { exact: true })).toHaveValue('48')
})

test('сотрудник: шаблон комментария описывает фактические изменения условий', async ({ page }) => {
  const a = app({})
  await open(page, a, `/bank/applications/${a.id}`)
  await page.getByRole('region', { name: 'Ответ клиента' }).getByRole('button', { name: 'Предложить выбранные клиентом условия' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Вставить шаблон' }).click()
  // клиент выбрал меньшую сумму на тот же срок — шаблон не обещает более длинный срок
  await expect(dialog.getByLabel('Комментарий для клиента')).toHaveValue(/меньшую сумму на тот же срок/)
  await expect(dialog.getByLabel('Комментарий для клиента')).not.toHaveValue(/более длинный срок/)
})

test('сотрудник: после решения ответ клиента — справка без призыва к действию', async ({ page }) => {
  const a = app({ status: 'issued' })
  await open(page, a, `/bank/applications/${a.id}`)
  const block = page.getByRole('region', { name: 'Ответ клиента' })
  await expect(block).toContainText('Клиент выбирал проверенный вариант')
  await expect(block).toContainText('Решение уже принято')
  await expect(block).not.toContainText('Условия формируете вы')
  await expect(block).not.toContainText('Ждёт вашего решения')
  await expect(block.getByRole('button')).toHaveCount(0)
})

test('сотрудник: обычная кнопка «Предложить другие условия» тоже ставит выбор клиента первым, «Использовать черновик» — условия черновика', async ({ page }) => {
  const a = app({})
  await open(page, a, `/bank/applications/${a.id}`)
  await page.getByRole('button', { name: 'Другие условия', exact: true }).click()
  await expect(page.getByRole('dialog').getByLabel('Сумма', { exact: true })).toHaveValue(/2\D?900\D?000/)
  await page.getByRole('dialog').getByRole('button', { name: /Закрыть|Отмена/ }).first().click()
  await page.getByRole('button', { name: 'Использовать черновик' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Сумма', { exact: true })).toHaveValue(/3\D?600\D?000/)
  await expect(dialog.getByLabel('Комментарий для клиента')).toHaveValue('Текст черновика про нагрузку')
})

test('сотрудник: «не подходит» — причина и комментарий, условия не подставляются, кнопки подстановки нет', async ({ page }) => {
  const a = app({ navigator: nav({ at, kind: 'not_suitable', candidateId: null, amount: null, term: null, reason: 'payment_too_high', comment: 'Платёж выше бюджета' }) })
  await open(page, a, `/bank/applications/${a.id}`)
  const block = page.getByRole('region', { name: 'Ответ клиента' })
  await expect(block).toContainText('Клиент сообщил, что варианты не подходят')
  await expect(block).toContainText('Слишком большой платёж')
  await expect(block).toContainText('Платёж выше бюджета')
  await expect(block.getByRole('button', { name: /Предложить выбранные/ })).toHaveCount(0)
})

test('сотрудник: без ответа клиента блока нет', async ({ page }) => {
  const a = app({ navigator: nav(null) })
  await open(page, a, `/bank/applications/${a.id}`)
  await expect(page.getByRole('region', { name: 'Ответ клиента' })).toHaveCount(0)
})

test('очередь: заявка с ответом клиента помечена «Клиент ответил»', async ({ page }) => {
  const a = app({ clientResponded: true })
  await open(page, a, '/bank')
  await expect(page.getByTestId('queue-cards').getByText('Клиент ответил · требует решения').or(page.getByTestId('queue-note')).first()).toContainText('Клиент ответил · требует решения')
})

test('БКИ: есть данные бюро — они показаны, расхождение с анкетой видно двумя значениями', async ({ page }) => {
  const history = { activeLoans: 2, totalDebt: 1500000, monthlyPayments: 70000, maxOverdueDays12m: 0, currentOverdueDays: 0 }
  const a = app({ enrichment: enrichment(history) })
  await open(page, a, `/bank/applications/${a.id}`)
  const details = page.getByRole('region', { name: 'Данные компании' })
  await expect(details).toContainText('Данные бюро')
  await expect(details).toContainText(/1\D?500\D?000/)
  await expect(details).toContainText('Со слов клиента') // цифры анкеты отличаются от бюро
  await expect(details).not.toContainText('Не запрашивался')
  await expect(page.getByRole('region', { name: 'Данные компании' }).getByText(/расходятся/)).toBeVisible()
})

test('БКИ: запрос был, сведения не подтверждены — не «пройдена» и не «не запрашивалось»', async ({ page }) => {
  const a = app({ enrichment: enrichment(null) })
  await open(page, a, `/bank/applications/${a.id}`)
  await expect(page.getByRole('region', { name: 'Данные компании' })).toContainText('Бюро не подтвердило')
  const checks = page.locator('main')
  await expect(checks).toContainText('Сведения бюро не подтверждены')
  await expect(checks).not.toContainText('Бюро не запрашивалось')
  await expect(checks).not.toContainText('Запрос в БКИ')
})

test('БКИ: обогащения ещё не было — честно «ещё не запрашивались», со слов клиента', async ({ page }) => {
  const a = app({ enrichment: null, navigator: null })
  await open(page, a, `/bank/applications/${a.id}`)
  const details = page.getByRole('region', { name: 'Данные компании' })
  await expect(details).toContainText('Со слов клиента')
  await expect(details).toContainText('Ещё не запрашивались')
})

test('карточка сотрудника: шкала этапов в одну строку на широком экране, кнопка ответа рядом с условиями клиента', async ({ page }) => {
  const a = app({})
  await page.setViewportSize({ width: 1280, height: 900 })
  await open(page, a, `/bank/applications/${a.id}`)
  const items = page.getByRole('list', { name: 'Этапы рассмотрения заявки' }).getByRole('listitem')
  await expect(items).toHaveCount(7)
  const first = (await items.nth(0).boundingBox())!
  const last = (await items.nth(6).boundingBox())!
  expect(Math.abs(first.y - last.y)).toBeLessThan(4) // этапы в одной строке
  const block = page.getByRole('region', { name: 'Ответ клиента' })
  expect((await block.boundingBox())!.height).toBeLessThan(230)
  const button = (await block.getByRole('button', { name: 'Предложить выбранные клиентом условия' }).boundingBox())!
  const amount = (await block.getByText(/2\D?900\D?000/).first().boundingBox())!
  expect(Math.abs(button.y - amount.y)).toBeLessThan(80) // кнопка рядом, а не под текстом
})

test('карточка сотрудника: на узкой колонке шкала этапов идёт столбцом без горизонтальной прокрутки', async ({ page }) => {
  const a = app({})
  await page.setViewportSize({ width: 390, height: 900 })
  await open(page, a, `/bank/applications/${a.id}`)
  const items = page.getByRole('list', { name: 'Этапы рассмотрения заявки' }).getByRole('listitem')
  const first = (await items.nth(0).boundingBox())!
  const last = (await items.nth(6).boundingBox())!
  expect(last.y).toBeGreaterThan(first.y + 100)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
})

test('карточка сотрудника: «почему и риски» черновика свёрнуты, «проверьте вручную» остаётся видимым', async ({ page }) => {
  const a = app({ aiDraft: { ...draft, rationale: ['Правило сработало'], risks: ['Риск нагрузки'], verify: ['Сверьте выручку'] } })
  await open(page, a, `/bank/applications/${a.id}`)
  await expect(page.getByText('Сверьте выручку')).toBeVisible()
  await expect(page.getByText('Правило сработало')).toBeHidden()
  await page.getByText('Почему и какие риски').click()
  await expect(page.getByText('Правило сработало')).toBeVisible()
  await expect(page.getByText('Риск нагрузки')).toBeVisible()
})
