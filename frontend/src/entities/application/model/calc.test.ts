import { expect, it } from 'vitest'
import { annuityPayment, annuitySchedule } from './calc'

it('график аннуитета закрывает долг, платёж совпадает с формулой платежа', () => {
  const { rows, payment, total, overpayment } = annuitySchedule(3_200_000, 48, 0.21)
  expect(rows).toHaveLength(48)
  expect(payment).toBeCloseTo(annuityPayment(3_200_000, 48, 0.21), 2)
  expect(rows.at(-1)!.balance).toBe(0)
  expect(rows.reduce((s, r) => s + r.principal, 0)).toBeCloseTo(3_200_000, 2)
  expect(overpayment).toBeCloseTo(total - 3_200_000, 2)
  expect(rows[0].interest).toBe(56_000)
})

it('без суммы или срока график пустой', () => {
  expect(annuitySchedule(0, 12, 0.2).rows).toEqual([])
})
