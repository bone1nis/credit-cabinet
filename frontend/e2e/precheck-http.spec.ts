import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { DraftPayload } from '../src/entities/application/model/types'
import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'

const review = `/client/applications/${applicationId}/edit?step=5`
const scoring = { score: 78, riskLevel: 'low', probabilityOfDefault: 0.04, factors: [], modelVersion: 'stub-rules-v0', isStub: true }
const pricing = { baseRate: 0.19, rate: 0.18, adjustments: [{ code: 'risk_high_zone', delta: -0.01, text: 'Оценка риска в высокой зоне' }], policyVersion: 'demo-1', complete: true }
type Answer = Record<string, unknown>
const preview: Answer = {
  scoring: null, outlook: null, needsAnalyst: true, counterAmount: null, counterTerm: null, monthlyPayment: 162681, debtLoad: 0.4364,
  explanation: 'Предварительный расчёт платежа. Недостаточно данных для проверки условий кредита.', trace: [], pricing: { ...pricing, rate: 0.19, adjustments: [], complete: false },
}
const full = (patch: Answer): Answer => ({ ...preview, scoring, pricing, explanation: 'Текст правил', ...patch })

/** Черновик шага 5: штатное сохранение возвращает новую версию, what-if отвечает по очереди заданными ответами. */
async function setup(page: Page, consent: boolean, answers: (Answer | number)[]) {
  const state = await setupResponsiveApi(page)
  state.application.form.consent = consent
  const saves: DraftPayload[] = []
  const calls: { amount: number; term: number }[] = []
  const events: string[] = []
  await page.route('**/draft', async route => {
    const body = route.request().postDataJSON() as DraftPayload
    saves.push(body)
    events.push('save')
    Object.assign(state.application, body, { version: state.application.version + 1, updatedAt: '2026-10-23T10:00:00Z' })
    await route.fulfill({ json: state.application })
  })
  await page.route('**/what-if', async route => {
    calls.push(route.request().postDataJSON())
    events.push('what-if')
    const answer = answers[Math.min(calls.length, answers.length) - 1]
    if (typeof answer === 'number') await route.fulfill({ status: answer, json: { code: 'service_unavailable', message: 'Сервис проверки временно недоступен' } })
    else await route.fulfill({ json: answer })
  })
  await page.goto(review)
  const block = page.getByRole('region', { name: 'Предварительная проверка' })
  await expect(block).toBeVisible()
  return { block, saves, calls, events }
}

test('до согласия — платёж, нагрузка и ставка без исхода; согласие сохраняется и запускает одну полную проверку', async ({ page }) => {
  // Даже известный стоп-фактор до согласия не показывается: проверка по правилам — после согласия.
  const { block, saves, calls } = await setup(page, false, [{ ...preview, outlook: 'decline', needsAnalyst: false, explanation: 'Стоп-фактор' }, full({ outlook: 'approve', needsAnalyst: false })])
  await expect(block).toContainText('162 681')
  await expect(block).toContainText('43,6%')
  await expect(block).toContainText('19%')
  await expect(block).toContainText('Поставьте согласие ниже — проверим заявку по правилам банка до отправки')
  await expect(block).not.toContainText('Стоп-фактор')
  await expect(block).toContainText('Это не решение банка. Итог — после проверки заявки.')
  expect(calls).toEqual([{ amount: 4500000, term: 36 }])

  // В Core Checkbox нативный input скрыт — отмечаем кликом по подписи, как пользователь.
  await page.getByText('Подтверждаю, что данные достоверны').click()
  await expect(page.getByRole('checkbox', { name: /даю согласие на запрос кредитной истории/ })).toBeChecked()
  await expect(block).toContainText('Проверки по правилам проходят')
  expect(saves).toHaveLength(1)
  expect(saves[0].form.consent).toBe(true)
  expect(saves[0].form.amount).toBe(4500000)
  expect(calls).toHaveLength(2)
  await expect(block).toContainText('18%')
  await block.getByText('Из чего сложилась ставка').click()
  await expect(block).toContainText('Надёжные показатели компании — ставка ниже')
})

test('встречные условия: «Применить» меняет только сумму и срок штатным сохранением и повторяет расчёт', async ({ page }) => {
  const { block, saves, calls, events } = await setup(page, true, [
    full({ outlook: 'counter_offer', needsAnalyst: false, counterAmount: 3600000, counterTerm: 48 }),
    full({ outlook: null, needsAnalyst: true, monthlyPayment: 109000, debtLoad: 0.31 }),
  ])
  await expect(block).toContainText('Вероятно, банк предложит другие условия: 3 600 000 ₽ на 48 месяцев.')
  await expect(block.getByRole('button', { name: 'Оставить как есть' })).toBeVisible()
  await block.getByRole('button', { name: 'Применить' }).click()
  await expect(block).toContainText('Заявку рассмотрит сотрудник')
  await expect(block).toContainText('Условия изменены на 3 600 000 ₽ на 48 месяцев.')
  expect(saves).toHaveLength(1)
  expect(saves[0].form.amount).toBe(3600000)
  expect(saves[0].form.term).toBe(48)
  expect(saves[0].form.revenue).toBe(18000000)
  expect(calls).toEqual([{ amount: 4500000, term: 36 }, { amount: 3600000, term: 48 }])
  // Полная проверка backend — только по сохранённым условиям: расчёт уходит после сохранения, а не раньше.
  expect(events).toEqual(['what-if', 'save', 'what-if'])
  await expect(page.getByRole('region', { name: 'Параметры кредита' })).toContainText('3 600 000')
})

test('«Оставить как есть» убирает кнопки, условия остаются в тексте, сохранения нет', async ({ page }) => {
  const { block, saves } = await setup(page, true, [full({ outlook: 'counter_offer', needsAnalyst: false, counterAmount: 3600000, counterTerm: 48 })])
  await block.getByRole('button', { name: 'Оставить как есть' }).click()
  await expect(block.getByRole('button', { name: 'Применить' })).toHaveCount(0)
  await expect(block).toContainText('3 600 000 ₽ на 48 месяцев')
  expect(saves).toHaveLength(0)
})

test('отказ показывает причину правил без совета изменить сумму или срок', async ({ page }) => {
  const reason = 'Автоматический отказ по стоп-фактору: бизнесу меньше 3 месяцев. Это условия, которые нельзя исправить в рамках заявки: подайте новую, когда они изменятся.'
  const { block } = await setup(page, true, [full({ scoring: null, outlook: 'decline', needsAnalyst: false, explanation: reason })])
  await expect(block).toContainText(reason)
  await expect(block).not.toContainText(/уменьшите|увеличьте|меньшую сумму|больший срок|Применить/i)
  await expect(block.getByRole('button')).toHaveCount(0)
})

test('без оценки после согласия — только платёж и нагрузка, без исхода', async ({ page }) => {
  const { block } = await setup(page, true, [preview])
  await expect(block).toContainText('162 681')
  await expect(block).not.toContainText(/проходят|рассмотрит|другие условия|Проверяем/)
})

test('ошибка проверки не подменяется расчётом, «Повторить» восстанавливает ответ', async ({ page }) => {
  const { block, calls } = await setup(page, true, [503, full({ outlook: null, needsAnalyst: true })])
  await expect(block).toContainText('Не удалось выполнить проверку')
  await expect(block).toContainText('Сервис проверки временно недоступен')
  await expect(block).not.toContainText('162 681')
  await block.getByRole('button', { name: 'Повторить' }).click()
  await expect(block).toContainText('Заявку рассмотрит сотрудник')
  expect(calls).toHaveLength(2)
})

test('доступность: axe без нарушений, состояние объявляется через aria-live', async ({ page }) => {
  const { block } = await setup(page, true, [full({ outlook: 'counter_offer', needsAnalyst: false, counterAmount: 3600000, counterTerm: 48 })])
  await expect(block).toContainText('другие условия')
  await expect(block.locator('[aria-live="polite"]')).toContainText('другие условия')
  const result = await new AxeBuilder({ page }).include('.precheck').analyze()
  expect(result.violations).toEqual([])
})

test('390 px: блок без горизонтальной прокрутки страницы', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { block } = await setup(page, true, [full({ outlook: 'counter_offer', needsAnalyst: false, counterAmount: 3600000, counterTerm: 48 })])
  await expect(block).toContainText('другие условия')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
