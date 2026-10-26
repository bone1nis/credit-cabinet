import { request } from '@/shared/api'
import type { ProductId } from '../model/types'

export interface ProductHint {
  productCode: ProductId
  confidence: number
  reason: string
  /** ai — ИИ-сервис подбора; stub — ключевые слова на backend (запасной путь); иное значение — внешний сервис подбора. */
  source: string
}

/** Подсказка по свободному описанию: не выбирает продукт и не означает одобрения. Ошибка сервиса не подменяется ответом. */
export const recommendProduct = (purposeText: string, signal?: AbortSignal) =>
  request<ProductHint>('/recommend', { method: 'POST', body: { purposeText }, signal })

/** Ниже порога подсказка слишком неуверенна: честнее предложить выбрать вручную. */
export const HINT_MIN_CONFIDENCE = 0.5
