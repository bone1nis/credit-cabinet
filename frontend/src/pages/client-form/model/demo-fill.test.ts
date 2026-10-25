import { expect, it } from 'vitest'
import { demoCompanies } from '@/entities/demo'
import { demoFill, pickDemoCompany } from './demo-fill'

it('компания сценария берётся, только если совпадает продукт', () => {
  const bakery = demoCompanies.find((c) => c.product === 'equipment')!
  expect(pickDemoCompany('equipment', bakery.inn)).toBe(bakery)
  expect(pickDemoCompany('working', bakery.inn).product).toBe('working')
})

it('заполняется только текущий шаг; документы и согласие — нет', () => {
  const c = demoCompanies[0]
  expect(demoFill(1, c)).toEqual({ amount: c.amount, term: c.term, purpose: c.purpose, what: c.what })
  expect(demoFill(2, c)).not.toHaveProperty('amount')
  expect(demoFill(3, c)).toMatchObject({ revenue: c.revenue, fromStatement: {} })
  expect(demoFill(4, c)).toBeNull()
  expect(demoFill(5, c)).toBeNull()
})
