import { describe, expect, it } from 'vitest'
import { setCatalog, products, debtLoadLimit, productOrder, type ProductDto } from './catalog'
import { validateStep } from './validation'
import { blankForm } from './transitions'
import { requestedPayment } from './calc'

const product: ProductDto = {
  id: 'equipment', name: 'Тестовые условия банка', forText: 'Техника',
  minAmount: 700000, maxAmount: 900000, minTerm: 9, maxTerm: 18, rate: 0,
  requiredDocuments: ['reports'], optionalDocuments: ['statement'], purposes: ['Новая цель'], note: 'Тест',
}
describe('серверный каталог и условия', () => {
  it('применяет отличающиеся лимиты, ставку, документы и порог без локального тарифа', () => {
    setCatalog([product], { maxDebtLoad: 0.22 })
    expect(productOrder).toEqual(['equipment'])
    expect(debtLoadLimit).toBe(0.22)
    const form = { ...blankForm(), amount: 600000, term: 20, purpose: 'Новая цель', what: 'Оборудование' }
    expect(validateStep(1, 'equipment', form, {})).toMatchObject({ amount: expect.any(String), term: expect.any(String) })
    expect(validateStep(4, 'equipment', form, {})).toEqual({ 'doc:reports': expect.any(String) })
    expect(products.equipment.purposes).toEqual(['Новая цель'])
    expect(requestedPayment({ ...form, amount: 800000, term: 10 }, 'equipment')).toBe(80000)
  })
  it('не заменяет каталог частично при ошибке данных', () => {
    setCatalog([product], { maxDebtLoad: 0.22 })
    expect(() => setCatalog([{ ...product, rate: -1 }], { maxDebtLoad: 0.3 })).toThrow()
    expect(products.equipment.rate).toBe(0)
    expect(debtLoadLimit).toBe(0.22)
    expect(() => setCatalog([], { maxDebtLoad: 0.35 })).toThrow()
  })
})
