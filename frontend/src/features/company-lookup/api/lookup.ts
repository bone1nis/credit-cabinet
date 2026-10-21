import { type CompanyInfo } from '@/entities/application'
import { ApiError, request } from '@/shared/api'

/**
 * Поиск компании по ИНН. Возвращает null, если компании нет в реестре.
 * Источник данных определяет backend.
 */
export async function lookupCompany(inn: string): Promise<CompanyInfo | null> {
  try {
    return await request<CompanyInfo>(`/companies/${encodeURIComponent(inn)}`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}
