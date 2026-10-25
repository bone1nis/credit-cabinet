import type { ApplicationForm, ProductId } from '@/entities/application'
import { demoCompanies, findDemoCompany, presetForm, type DemoCompany } from '@/entities/demo'

/** Компания для демо-заполнения: из запущенного сценария, если подходит продукт, иначе первая с тем же продуктом. */
export function pickDemoCompany(productId: ProductId, runInn: string | null | undefined): DemoCompany {
  const run = runInn ? findDemoCompany(runInn) : undefined
  return (run?.product === productId ? run : undefined) ?? demoCompanies.find((c) => c.product === productId) ?? demoCompanies[0]
}

/**
 * Поля текущего шага из синтетики демо-компании. Шаги «Документы» и «Проверка» не заполняются:
 * файлы клиент загружает сам, согласие — его явное действие.
 */
export function demoFill(step: number, company: DemoCompany): Partial<ApplicationForm> | null {
  const p = presetForm(company)
  if (step === 1) return { amount: p.amount, term: p.term, purpose: p.purpose, what: p.what }
  if (step === 2) return { inn: p.inn, contactName: p.contactName, position: p.position, phone: p.phone }
  if (step === 3) return { revenue: p.revenue, expenses: p.expenses, debt: p.debt, payments: p.payments, fromStatement: {} }
  return null
}
