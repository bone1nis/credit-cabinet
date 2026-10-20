import { demoCompany, type CompanyInfo } from '@/entities/application'
import { ApiError, request } from '@/shared/api'
import { env } from '@/shared/config'

/**
 * Поиск компании по ИНН. Возвращает null, если компании нет в реестре.
 * Mock: заранее заготовленная запись только для ИНН 7701234567 — реальный ЕГРЮЛ не запрашивается.
 */
export async function lookupCompany(inn: string): Promise<CompanyInfo | null> {
  if (env.apiMode === 'mock') {
    await new Promise((resolve) => setTimeout(resolve, 900))
    return inn === demoCompany.inn ? demoCompany : null
  }
  try {
    return await request<CompanyInfo>(`/companies/${encodeURIComponent(inn)}`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}
