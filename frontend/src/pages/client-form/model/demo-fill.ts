import type { ApplicationForm, Attachment, DocumentKey, Product, ProductId } from '@/entities/application'
import { demoCompanies, findDemoCompany, presetForm, type DemoCompany } from '@/entities/demo'

/** Компания для демо-заполнения: из запущенного сценария, если подходит продукт, иначе первая с тем же продуктом. */
export function pickDemoCompany(productId: ProductId, runInn: string | null | undefined): DemoCompany {
  const run = runInn ? findDemoCompany(runInn) : undefined
  return (run?.product === productId ? run : undefined) ?? demoCompanies.find((c) => c.product === productId) ?? demoCompanies[0]
}

/**
 * Поля текущего шага из синтетики демо-компании. Стоимость покупки — сумма кредита и 10% своих средств,
 * чтобы Навигатор показал покрытие покупки. Шаг «Документы» — demoDocuments, шаг «Проверка» — согласие.
 */
export function demoFill(step: number, company: DemoCompany): Partial<ApplicationForm> | null {
  const p = presetForm(company)
  if (step === 1) {
    const ownFunds = Math.round((company.amount * 0.1) / 10_000) * 10_000
    return { amount: p.amount, term: p.term, purpose: p.purpose, what: p.what, purchaseCost: company.amount + ownFunds, ownFunds }
  }
  if (step === 2) return { inn: p.inn, contactName: p.contactName, position: p.position, phone: p.phone }
  if (step === 3) return { revenue: p.revenue, expenses: p.expenses, debt: p.debt, payments: p.payments, fromStatement: {} }
  if (step === 5) return { consent: true }
  return null
}

/** Слоты продукта, куда демо-заполнение загрузит файлы: только пустые, уже приложенное не заменяется. */
export const emptyDocumentSlots = (product: Pick<Product, 'documents'>, documents: Partial<Record<DocumentKey, Attachment>>) =>
  product.documents.filter((key) => !documents[key])
