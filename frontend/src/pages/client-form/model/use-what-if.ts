import { useEffect, useState } from 'react'
import { calculateWhatIf, type ApplicationForm, type DraftPayload, type Product, type WhatIfResponse } from '@/entities/application'

export interface WhatIfState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  result: WhatIfResponse | null
  message: string | null
  retry: () => void
}

// Сумма/срок отправляются в запросе, остальные сведения what-if берёт из сохранённой формы.
const profileKey = (form: ApplicationForm) => JSON.stringify({ ...form, amount: null, term: null })

export function useWhatIf(id: string, product: Product, form: ApplicationForm, saved: DraftPayload,
  persisted: boolean, active: boolean): WhatIfState {
  const [attempt, setAttempt] = useState(0)
  const [response, setResponse] = useState<{
    key: string; result: WhatIfResponse | null; error: string | null
  } | null>(null)
  const { amount, term } = form
  const profile = profileKey(form)
  const savedProfile = profileKey(saved.form)
  const message = !persisted ? 'Сохраните черновик, чтобы получить серверный расчёт'
    : product.id !== saved.product || profile !== savedProfile ? 'Сохраните изменения данных для актуального расчёта'
      : amount === null || term === null || !Number.isInteger(amount) || !Number.isInteger(term)
        || amount < product.min || amount > product.max || term < product.termMin || term > product.termMax
        ? 'Укажите сумму и срок в пределах продукта' : null
  const enabled = active && message === null
  const key = JSON.stringify([id, product.id, product.rate, amount, term, profile, attempt])

  useEffect(() => {
    if (!enabled || amount === null || term === null) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void calculateWhatIf(id, amount, term, controller.signal).then(result => {
        if (!controller.signal.aborted) setResponse({ key, result, error: null })
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setResponse({
          key, result: null, error: error instanceof Error ? error.message : 'Не удалось рассчитать условия',
        })
      })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [enabled, id, amount, term, key])

  const current = enabled && response?.key === key ? response : null
  return {
    status: !enabled ? 'idle' : !current ? 'loading' : current.error ? 'error' : 'ready',
    result: current?.result ?? null,
    message: !enabled ? message : current?.error ?? null,
    retry: () => setAttempt(value => value + 1),
  }
}
