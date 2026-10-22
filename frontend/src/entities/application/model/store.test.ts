import { beforeEach, describe, expect, it, vi } from 'vitest'
import { queryClient } from '@/shared/api'
import type { Application } from './types'

const saved = vi.hoisted(() => ({ app: null as unknown }))
vi.mock('../api', () => ({
  applicationRepository: { saveDraft: async () => saved.app, submit: async () => saved.app },
}))

import { applicationCommands } from './store'
import { blankForm } from './transitions'

const app = (id: string, over: Partial<Application> = {}): Application => ({
  id, number: id, ownership: 'client', product: 'equipment', status: 'draft', version: 1, form: blankForm(), documents: {},
  step: 1, maxStep: 1, createdAt: '2026-10-21T00:00:00Z', updatedAt: '2026-10-21T00:00:00Z', history: [], operationIds: [], ...over,
})

describe('кэш заявок после команд', () => {
  beforeEach(() => queryClient.clear())

  it('кладёт свежую версию в карточку и в загруженные списки, новее — выше', async () => {
    queryClient.setQueryData(['applications', 'client'], [app('a', { updatedAt: '2026-10-21T10:00:00Z' }), app('b')])
    saved.app = app('b', { updatedAt: '2026-10-22T00:00:00Z', version: 2 })
    await applicationCommands.saveDraft('b', {} as never, { expectedVersion: 1, operationId: 'k' })
    expect(queryClient.getQueryData<Application>(['application', 'b'])?.version).toBe(2)
    expect(queryClient.getQueryData<Application[]>(['applications', 'client'])?.map((a) => a.id)).toEqual(['b', 'a'])
  })

  it('не создаёт список, который ещё не загружался', async () => {
    saved.app = app('c')
    await applicationCommands.saveDraft('c', {} as never, { expectedVersion: 0, operationId: 'k' })
    expect(queryClient.getQueryData(['applications', 'bank'])).toBeUndefined()
    expect(queryClient.getQueryData(['applications', 'client'])).toBeUndefined()
  })

  it('отправленная заявка исчезает из черновиков и появляется в очереди банка, если список загружен', async () => {
    queryClient.setQueryData(['applications', 'bank'], [])
    saved.app = app('d', { status: 'manual_review', ownership: 'client' })
    await applicationCommands.submit('d', { expectedVersion: 1, operationId: 'k' })
    expect(queryClient.getQueryData<Application[]>(['applications', 'bank'])?.map((a) => a.id)).toEqual(['d'])
  })

  it('ответ команды без navigator/pricing не стирает их в карточке и помечает карточку к перечитыванию', async () => {
    const navigator = { revision: 'r1', state: 'current', obstacles: [], candidates: [] } as unknown as Application['navigator']
    const pricing = { rate: 21 } as unknown as Application['pricing']
    queryClient.setQueryData(['application', 'e'], app('e', { status: 'manual_review', navigator, pricing }))
    saved.app = app('e', { status: 'manual_review', version: 2, navigator: null, pricing: null })
    await applicationCommands.submit('e', { expectedVersion: 1, operationId: 'k' })
    const cached = queryClient.getQueryData<Application>(['application', 'e'])
    expect(cached?.version).toBe(2)
    expect(cached?.navigator).toBe(navigator)
    expect(cached?.pricing).toBe(pricing)
    expect(queryClient.getQueryState(['application', 'e'])?.isInvalidated).toBe(true)
  })

  it('свежий navigator из ответа не заменяется прежним', async () => {
    const fresh = { revision: 'r2' } as unknown as Application['navigator']
    queryClient.setQueryData(['application', 'f'], app('f', { navigator: { revision: 'r1' } as never }))
    saved.app = app('f', { navigator: fresh })
    await applicationCommands.submit('f', { expectedVersion: 1, operationId: 'k' })
    expect(queryClient.getQueryData<Application>(['application', 'f'])?.navigator).toEqual(fresh)
  })
})
