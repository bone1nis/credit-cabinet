import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { calculateWhatIf, type ApplicationForm, type DraftPayload, type Product, type WhatIfResponse } from '@/entities/application'

export interface WhatIfState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  result: WhatIfResponse | null
  message: string | null
  retry: () => void
}

// Сумма/срок отправляются в запросе, остальные сведения what-if берёт из сохранённой формы.
const profileKey = (form: ApplicationForm) => JSON.stringify({ ...form, amount: null, term: null })

/**
 * Серверный расчёт платежа и нагрузки: ключ запроса — сумма, срок и данные заявки, поздние ответы по другим ключам отбрасываются.
 * delay — пауза после последнего изменения (слайдеры шага 1); на шагах без слайдеров запрос уходит сразу и один раз.
 * savedTermsOnly — считать только сохранённые сумму и срок: полная предварительная проверка backend выполняется
 * лишь для сохранённых условий, поэтому до окончания сохранения (например, после «Применить») запрос не отправляется.
 */
export function useWhatIf(id: string, product: Product, form: ApplicationForm, saved: DraftPayload,
  persisted: boolean, active: boolean, delay = 400, savedTermsOnly = false): WhatIfState {
  const { amount, term } = form
  const profile = profileKey(form)
  const savedProfile = profileKey(saved.form)
  const message = !persisted ? 'Сохраните черновик, чтобы получить серверный расчёт'
    : product.id !== saved.product || profile !== savedProfile
      || (savedTermsOnly && (amount !== saved.form.amount || term !== saved.form.term)) ? 'Сохраните изменения данных для актуального расчёта'
      : amount === null || term === null || !Number.isInteger(amount) || !Number.isInteger(term)
        || amount < product.min || amount > product.max || term < product.termMin || term > product.termMax
        ? 'Укажите сумму и срок в пределах продукта' : null
  const enabled = active && message === null

  // Запрос уходит через delay мс после последнего изменения суммы, срока или данных, в том числе при первом открытии.
  const signature = enabled ? JSON.stringify([id, product.id, product.rate, amount, term, profile]) : null
  const [settledSignature, setSettledSignature] = useState<string | null>(null)
  useEffect(() => {
    if (signature === null) return
    const timer = setTimeout(() => setSettledSignature(signature), delay)
    return () => clearTimeout(timer)
  }, [signature, delay])
  const settled = signature !== null && settledSignature === signature
  const query = useQuery({
    queryKey: ['what-if', id, product.id, product.rate, amount, term, profile],
    queryFn: ({ signal }) => calculateWhatIf(id, amount!, term!, signal),
    enabled: settled,
    // Расчёт не переиспользуется между правками: каждое сочетание считается заново.
    gcTime: 0,
    staleTime: 0,
  })

  const loading = enabled && (!settled || query.isFetching)
  return {
    status: !enabled ? 'idle' : loading ? 'loading' : query.isError ? 'error' : query.data ? 'ready' : 'loading',
    result: enabled && !loading ? (query.data ?? null) : null,
    message: !enabled ? message : !loading && query.isError ? (query.error instanceof Error ? query.error.message : 'Не удалось рассчитать условия') : null,
    retry: () => void query.refetch(),
  }
}
