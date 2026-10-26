import type { ApplicationForm } from '@/entities/application'
import { useDemoRun } from './run'
import { findDemoCompany, type DemoCompany } from './companies'

/** Компания запущенного сценария клиента: её данные подставляются в новую заявку, пользователь проходит и отправляет её сам. */
export function useDemoPreset(): DemoCompany | null {
  const run = useDemoRun()
  return (run?.prefill && findDemoCompany(run.companyInn)) || null
}

/** Поля анкеты из данных компании. Реестр (company) пользователь подтягивает кнопкой «Найти». */
export function presetForm(c: DemoCompany): Partial<ApplicationForm> {
  return {
    inn: c.inn,
    amount: c.amount,
    term: c.term,
    purpose: c.purpose,
    what: c.what,
    revenue: c.revenue,
    expenses: c.expenses,
    debt: c.debt,
    payments: c.payments,
    contactName: c.contact.name,
    position: c.contact.position,
    phone: c.contact.phone,
  }
}

/** Компания запущенного сценария (для шапки кабинета и подписей), даже если сценарий начался у сотрудника. */
export function useDemoCompany(): DemoCompany | null {
  const run = useDemoRun()
  return findDemoCompany(run?.companyInn) ?? null
}
