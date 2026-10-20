import {
  DomainError,
  createDraft,
  decide,
  provideDocuments,
  respondToOffer,
  saveDraft,
  submit,
} from '../model/transitions'
import type { Application, CommandMeta } from '../model/types'
import type { ApplicationRepository, DemoControls, ListScope } from './repository'
import { seedApplications } from './seed'

export const MOCK_STORAGE_KEY = 'credit-cabinet:v2:applications'

export interface StoragePort {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function isApplicationList(value: unknown): value is Application[] {
  return (
    Array.isArray(value) &&
    value.every((a) => a && typeof a.id === 'string' && a.form && Array.isArray(a.history) && Array.isArray(a.operationIds))
  )
}

/**
 * Mock-реализация. Единственное место, которое знает про localStorage.
 * Не выполняет скоринг и не проверяет личность: роль — только вкладка интерфейса.
 */
export function createMockRepository(storage: StoragePort, now: () => Date = () => new Date()) {
  function read(): Application[] {
    const raw = storage.getItem(MOCK_STORAGE_KEY)
    if (raw === null) {
      const initial = seedApplications()
      write(initial)
      return initial
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
    if (!isApplicationList(parsed))
      throw new Error('Сохранённые демо-данные повреждены. Нажмите «Сбросить демо-данные».')
    return parsed
  }

  function write(items: Application[]) {
    try {
      storage.setItem(MOCK_STORAGE_KEY, JSON.stringify(items))
    } catch {
      throw new Error('Не удалось сохранить данные: хранилище браузера недоступно или заполнено.')
    }
  }

  /** Применяет команду: проверяет идемпотентность и версию, сохраняет результат. */
  function mutate(id: string, meta: CommandMeta, apply: (current: Application | undefined) => Application) {
    const items = read()
    const current = items.find((a) => a.id === id)
    if (current?.operationIds.includes(meta.operationId)) return current
    if ((current?.version ?? 0) !== meta.expectedVersion)
      throw new DomainError('conflict', 'Заявка изменилась в другой вкладке. Данные обновлены — повторите действие.')
    const next = apply(current)
    write([next, ...items.filter((a) => a.id !== id)])
    return next
  }

  const need = (a: Application | undefined) => {
    if (!a) throw new DomainError('not_found', 'Заявка не найдена.')
    return a
  }

  const repository: ApplicationRepository & DemoControls = {
    async list(scope: ListScope) {
      const items = read()
      return scope === 'bank'
        ? items.filter((a) => a.status !== 'draft')
        : items.filter((a) => a.ownership === 'client')
    },
    async get(id) {
      return need(read().find((a) => a.id === id))
    },
    async saveDraft(id, payload, meta) {
      return mutate(id, meta, (current) => {
        // Первое сохранение создаёт черновик под id, выданным клиентом.
        const target = current ?? createDraft(payload.product, now(), undefined, id)
        return saveDraft(target, payload, now(), meta.operationId)
      })
    },
    async submit(id, meta) {
      return mutate(id, meta, (c) => submit(need(c), now(), meta.operationId))
    },
    async provideDocuments(id, documents, meta) {
      return mutate(id, meta, (c) => provideDocuments(need(c), documents, now(), meta.operationId))
    },
    async decide(id, decision, meta) {
      return mutate(id, meta, (c) => decide(need(c), decision, now(), meta.operationId))
    },
    async respondToOffer(id, response, meta) {
      return mutate(id, meta, (c) => respondToOffer(need(c), response, now(), meta.operationId))
    },
    async reset(options) {
      write(seedApplications(options))
    },
  }
  return repository
}
