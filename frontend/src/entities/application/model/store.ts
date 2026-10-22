import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ApiError, queryClient } from '@/shared/api'
import { applicationRepository } from '../api'
import type { ListScope } from '../api/repository'
import type {
  Application,
  Attachment,
  BankDecision,
  CommandMeta,
  DocumentKey,
  DraftPayload,
  NavigatorResponseInput,
  OfferResponse,
} from './types'

type LoadStatus = 'loading' | 'ready' | 'error'

const scopes: ListScope[] = ['client', 'bank']
const listKey = (scope: ListScope) => ['applications', scope] as const
const oneKey = (id: string) => ['application', id] as const

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Не удалось загрузить данные')

const belongs = (scope: ListScope, a: Application) => (scope === 'client' ? a.ownership === 'client' : a.status !== 'draft')

/** Кладёт свежую версию заявки в кэш: карточку и уже загруженные списки. Незагруженные списки не трогаем. */
function upsert(app: Application) {
  // Ответы команд и списки приходят без navigator/pricing (их отдаёт только подробный GET): не затираем ими
  // уже загруженное и тут же перечитываем карточку с сервера.
  const previous = queryClient.getQueryData<Application>(oneKey(app.id))
  queryClient.setQueryData<Application>(oneKey(app.id), {
    ...app,
    navigator: app.navigator ?? previous?.navigator ?? null,
    pricing: app.pricing ?? previous?.pricing ?? null,
  })
  void queryClient.invalidateQueries({ queryKey: oneKey(app.id), exact: true })
  for (const scope of scopes) {
    queryClient.setQueryData<Application[]>(listKey(scope), (items) => {
      if (!items) return items
      const rest = items.filter((a) => a.id !== app.id)
      if (!belongs(scope, app)) return rest
      return [app, ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    })
  }
}

/** Заявка из уже загруженных списков: показываем сразу, пока карточка обновляется с сервера. */
const fromLists = (id: string) =>
  scopes.flatMap((scope) => queryClient.getQueryData<Application[]>(listKey(scope)) ?? []).find((a) => a.id === id)

/** pollMs — периодически обновлять список (для backend: статусы меняются без участия пользователя). */
export function useApplications(scope: ListScope, options: { pollMs?: number } = {}) {
  const { pollMs } = options
  const query = useQuery({
    queryKey: listKey(scope),
    queryFn: () => applicationRepository.list(scope),
    refetchInterval: pollMs || false,
  })
  // Пока идёт повторная загрузка, показываем прежние данные; ошибка не стирает уже загруженный список.
  const status: LoadStatus = query.data ? (query.isError ? 'error' : 'ready') : query.isError ? 'error' : 'loading'
  const reload = useCallback(async () => {
    await query.refetch()
  }, [query])
  return {
    items: query.data ?? [],
    status,
    error: query.isError ? messageOf(query.error) : null,
    reload,
  }
}

/**
 * pollWhile — пока заявка в таком состоянии, обновлять её каждые pollMs
 * (например, идут автоматические этапы или ждём черновик ИИ).
 */
export function useApplication(
  id: string | undefined,
  options: { pollMs?: number; pollWhile?: (application: Application) => boolean } = {},
) {
  const { pollMs, pollWhile } = options
  const query = useQuery({
    queryKey: oneKey(id ?? ''),
    queryFn: () => applicationRepository.get(id!),
    enabled: Boolean(id),
    placeholderData: () => (id ? fromLists(id) : undefined),
    // Тихое обновление: ошибки опроса не меняют экран, их повторит следующий опрос.
    refetchInterval: (q) => (pollMs && q.state.data && pollWhile?.(q.state.data) ? pollMs : false),
  })
  const application = query.data
  const notFound = query.error instanceof ApiError && query.error.status === 404
  const reload = useCallback(async () => {
    await query.refetch()
  }, [query])
  return {
    application,
    /** Пока идёт первая загрузка. */
    loading: Boolean(id) && !application && !query.isError,
    notFound: notFound && !application,
    error: query.isError && !notFound ? messageOf(query.error) : null,
    reload,
  }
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
  async respondToNavigator(id: string, input: NavigatorResponseInput, meta: CommandMeta) {
    const app = await applicationRepository.respondToNavigator(id, input, meta)
    upsert(app)
    return app
  },
  async sign(id: string, meta: CommandMeta) {
    const app = await applicationRepository.sign(id, meta)
    upsert(app)
    return app
  },
}
