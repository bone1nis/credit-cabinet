import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { MOCK_STORAGE_KEY } from '../api/mock-repository'
import { ApiError } from '@/shared/api'
import { applicationRepository } from '../api'
import { DomainError } from './transitions'
import type { ListScope } from '../api/repository'
import type {
  Application,
  Attachment,
  BankDecision,
  CommandMeta,
  DocumentKey,
  DraftPayload,
  OfferResponse,
} from './types'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error' | 'not_found'

interface ScopeState {
  items: Application[]
  status: LoadStatus
  error: string | null
}

interface State {
  client: ScopeState
  bank: ScopeState
  /** Заявки, загруженные по id (например, прямая ссылка на карточку). */
  single: Record<string, Application>
}

const empty = (): ScopeState => ({ items: [], status: 'idle', error: null })
let state: State = { client: empty(), bank: empty(), single: {} }
const listeners = new Set<() => void>()

function setState(next: State) {
  state = next
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Не удалось загрузить данные')

const belongs = (scope: ListScope, a: Application) => (scope === 'client' ? a.ownership === 'client' : a.status !== 'draft')

async function load(scope: ListScope) {
  const current = state[scope]
  setState({ ...state, [scope]: { ...current, status: current.status === 'ready' ? 'ready' : 'loading', error: null } })
  try {
    const items = await applicationRepository.list(scope)
    setState({ ...state, [scope]: { items, status: 'ready', error: null } })
  } catch (e) {
    setState({ ...state, [scope]: { items: current.items, status: 'error', error: messageOf(e) } })
  }
}

/** Кладёт свежую версию заявки в кэш всех списков. */
function upsert(app: Application) {
  const patch = (scope: ListScope): ScopeState => {
    const s = state[scope]
    const rest = s.items.filter((a) => a.id !== app.id)
    if (!belongs(scope, app)) return { ...s, items: rest }
    const sorted = [app, ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return { ...s, items: sorted }
  }
  setState({ client: patch('client'), bank: patch('bank'), single: { ...state.single, [app.id]: app } })
}

function reloadLoaded() {
  for (const scope of ['client', 'bank'] as const) if (state[scope].status !== 'idle') void load(scope)
}

/** Сброс кэша после «Сбросить демо-данные». */
export function invalidateApplications() {
  setState({ client: empty(), bank: empty(), single: {} })
}

if (typeof window !== 'undefined') {
  // Изменения из другой вкладки (клиент и банк открыты рядом).
  window.addEventListener('storage', (e) => {
    if (e.key === MOCK_STORAGE_KEY || e.key === null) {
      setState({ ...state, single: {} })
      reloadLoaded()
    }
  })
}

/** pollMs — периодически обновлять список (для backend: статусы меняются без участия пользователя). */
export function useApplications(scope: ListScope, options: { pollMs?: number } = {}) {
  const { pollMs } = options
  const snapshot = useSyncExternalStore(subscribe, () => state[scope])
  useEffect(() => {
    void load(scope)
  }, [scope])
  useEffect(() => {
    if (!pollMs) return
    const timer = setInterval(() => void load(scope), pollMs)
    return () => clearInterval(timer)
  }, [scope, pollMs])
  const reload = useCallback(() => load(scope), [scope])
  return { ...snapshot, reload }
}

/**
 * pollWhile — пока заявка в таком состоянии, обновлять её каждые pollMs
 * (например, идут автоматические этапы или ждём черновик ИИ).
 */
export function useApplication(
  id: string | undefined,
  options: { pollMs?: number; pollWhile?: (application: Application) => boolean } = {},
) {
  const cached = useSyncExternalStore(subscribe, () =>
    id ? (state.single[id] ?? state.client.items.find((a) => a.id === id) ?? state.bank.items.find((a) => a.id === id)) : undefined,
  )
  const [status, setStatus] = useLoadStatus()
  const fetchOne = useCallback(async () => {
    if (!id) return
    setStatus({ state: 'loading', error: null })
    try {
      upsert(await applicationRepository.get(id))
      setStatus({ state: 'ready', error: null })
    } catch (e) {
      const notFound = (e instanceof DomainError && e.code === 'not_found') || (e instanceof ApiError && e.status === 404)
      setStatus({ state: notFound ? 'not_found' : 'error', error: messageOf(e) })
    }
  }, [id, setStatus])
  useEffect(() => {
    void fetchOne()
  }, [fetchOne])

  const polling = Boolean(cached && options.pollMs && options.pollWhile?.(cached))
  useEffect(() => {
    if (!id || !polling || !options.pollMs) return
    // Тихое обновление: без смены состояния загрузки, ошибки повторит следующий опрос.
    const timer = setInterval(() => {
      applicationRepository.get(id).then(upsert, () => undefined)
    }, options.pollMs)
    return () => clearInterval(timer)
  }, [id, polling, options.pollMs])
  return {
    application: cached,
    /** Пока идёт первая загрузка. */
    loading: (status.state === 'idle' || status.state === 'loading') && !cached,
    notFound: status.state === 'not_found' && !cached,
    error: status.state === 'error' ? status.error : null,
    reload: fetchOne,
  }
}

function useLoadStatus() {
  return useState<{ state: LoadStatus; error: string | null }>({ state: 'idle', error: null })
}

/** Команды изменяют заявку через репозиторий и обновляют кэш. */
export const applicationCommands = {
  async saveDraft(id: string, payload: DraftPayload, meta: CommandMeta) {
    const app = await applicationRepository.saveDraft(id, payload, meta)
    upsert(app)
    return app
  },
  async submit(id: string, meta: CommandMeta) {
    const app = await applicationRepository.submit(id, meta)
    upsert(app)
    return app
  },
  async provideDocuments(id: string, documents: Partial<Record<DocumentKey, Attachment>>, meta: CommandMeta) {
    const app = await applicationRepository.provideDocuments(id, documents, meta)
    upsert(app)
    return app
  },
  async decide(id: string, decision: BankDecision, meta: CommandMeta) {
    const app = await applicationRepository.decide(id, decision, meta)
    upsert(app)
    return app
  },
  /** Только backend: подготовить черновик решения для аналитика. */
  async prepareAiDraft(id: string) {
    if (!applicationRepository.requestAiDraft) throw new Error('Черновик решения доступен только при работе с backend.')
    const app = await applicationRepository.requestAiDraft(id)
    upsert(app)
    return app
  },
  async respondToOffer(id: string, response: OfferResponse, meta: CommandMeta) {
    const app = await applicationRepository.respondToOffer(id, response, meta)
    upsert(app)
    return app
  },
}
