import { expect, it } from 'vitest'
import { demoCompanies } from '@/entities/demo'
import type { Attachment, DocumentKey } from '@/entities/application'
import { demoFill, emptyDocumentSlots, pickDemoCompany } from './demo-fill'

it('компания сценария берётся, только если совпадает продукт', () => {
  const bakery = demoCompanies.find((c) => c.product === 'equipment')!
  expect(pickDemoCompany('equipment', bakery.inn)).toBe(bakery)
  expect(pickDemoCompany('working', bakery.inn).product).toBe('working')
})

it('заполняется текущий шаг, включая покупку и согласие', () => {
  const c = demoCompanies[0]
  expect(demoFill(1, c)).toMatchObject({ amount: c.amount, term: c.term, purpose: c.purpose, what: c.what })
  const { purchaseCost, ownFunds } = demoFill(1, c)!
  expect(purchaseCost).toBe(c.amount + ownFunds!)
  expect(ownFunds).toBeGreaterThan(0)
  expect(demoFill(2, c)).not.toHaveProperty('amount')
  expect(demoFill(3, c)).toMatchObject({ revenue: c.revenue, fromStatement: {} })
  expect(demoFill(4, c)).toBeNull()
  expect(demoFill(5, c)).toEqual({ consent: true })
})

it('документы — только в пустые слоты', () => {
  const product = { documents: ['invoice', 'statement', 'reports'] satisfies DocumentKey[] }
  expect(emptyDocumentSlots(product, {})).toEqual(['invoice', 'statement', 'reports'])
  expect(emptyDocumentSlots(product, { statement: {} as Attachment })).toEqual(['invoice', 'reports'])
})
