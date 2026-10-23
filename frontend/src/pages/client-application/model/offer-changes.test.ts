import { expect, it } from 'vitest'
import { offerChanges } from './offer-changes'

it('К2: та же сумма и больший срок — нет «Сумма меньше на 0 ₽»', () => {
  const lines = offerChanges({ diffPay: 40_000, diffTerm: 12, diffAmount: 0, requestedRate: 0.2, offerRate: 0.2 })
  expect(lines.join(' ')).not.toMatch(/Сумма меньше|0 ₽/)
  expect(lines[0]).toMatch(/^Платёж ниже на .* в месяц, срок длиннее на 12/)
})

it('К2: тот же срок — без «срок длиннее на 0»', () => {
  const lines = offerChanges({ diffPay: 50_000, diffTerm: 0, diffAmount: 1_600_000, requestedRate: 0.2, offerRate: 0.2 })
  expect(lines.join(' ')).not.toMatch(/срок/)
  expect(lines.join(' ')).toMatch(/Сумма меньше на 1\s600\s000\s₽ — эту часть нужно будет оплатить из собственных средств\./)
})

it('К1: «ставка та же» только при равных ставках, иначе обе ставки', () => {
  expect(offerChanges({ diffPay: 1, diffTerm: 0, diffAmount: 1, requestedRate: 0.2, offerRate: 0.2 })).toContain('Ставка та же — 20% годовых.')
  const other = offerChanges({ diffPay: 1, diffTerm: 0, diffAmount: 1, requestedRate: 0.2, offerRate: 0.215 }).join(' ')
  expect(other).not.toMatch(/та же/)
  expect(other).toMatch(/Ставка 21,5% вместо 20% годовых/)
})
