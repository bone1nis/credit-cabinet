import { request } from '@/shared/api'
import { setCatalog, type ProductDto } from '../model/catalog'

/** Без справочника не открываем формы: локальных запасных тарифов нет. */
export async function loadCatalog() {
  const [products, policy] = await Promise.all([
    request<ProductDto[]>('/products'),
    request<{ maxDebtLoad: number }>('/credit-policy'),
  ])
  setCatalog(products, policy)
}
