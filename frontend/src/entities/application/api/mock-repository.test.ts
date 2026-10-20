import { describe, expect, it } from 'vitest'
import { demoClientForm } from './seed'
import { createMockRepository, type StoragePort } from './mock-repository'
import { demoAttachment } from './seed'
import type { DraftPayload } from '../model/types'

const memory = (): StoragePort & { data: Map<string, string> } => {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

const payload = (): DraftPayload => ({
  product: 'equipment',
  form: { ...demoClientForm(), consent: true },
  documents: { invoice: demoAttachment('invoice'), statement: demoAttachment('statement') },
  step: 5,
  maxStep: 5,
})

const ID = 'client-app'
let op = 0
const meta = (expectedVersion: number, operationId = `op-${++op}`) => ({ expectedVersion, operationId })

describe('mock-репозиторий: общий источник заявок', () => {
  it('черновик клиента после отправки виден банку и переживает «перезагрузку» (новый экземпляр на том же хранилище)', async () => {
    const storage = memory()
    const repo = createMockRepository(storage)
    const draft = await repo.saveDraft(ID, payload(), meta(0))
    expect((await repo.list('bank')).some((a) => a.id === ID)).toBe(false) // черновики банк не видит
    await repo.submit(ID, meta(draft.version))

    const reloaded = createMockRepository(storage)
    const inBank = (await reloaded.list('bank')).find((a) => a.id === ID)
    expect(inBank?.status).toBe('manual_review')
    expect((await reloaded.list('client')).some((a) => a.id === ID)).toBe(true)
  })

  it('повтор с тем же ключом не создаёт дубликат заявки и не дублирует историю', async () => {
    const repo = createMockRepository(memory())
    const first = await repo.saveDraft(ID, payload(), meta(0, 'same'))
    const again = await repo.saveDraft(ID, payload(), meta(0, 'same'))
    expect(again.version).toBe(first.version)
    const mine = (await repo.list('client')).filter((a) => a.id === ID)
    expect(mine).toHaveLength(1)

    const sent = await repo.submit(ID, meta(first.version, 'submit-1'))
    const resent = await repo.submit(ID, meta(first.version, 'submit-1'))
    expect(resent.version).toBe(sent.version)
    expect(resent.history.filter((h) => h.to === 'submitted')).toHaveLength(1)
  })

  it('устаревшая версия отклоняется: второе решение по той же заявке не проходит', async () => {
    const repo = createMockRepository(memory())
    const d = await repo.saveDraft(ID, payload(), meta(0))
    const sent = await repo.submit(ID, meta(d.version))
    const decision = { kind: 'decline' as const, reasons: ['dti' as const], comment: 'Нагрузка выше допустимой для этой суммы' }
    await repo.decide(ID, decision, meta(sent.version))
    await expect(repo.decide(ID, decision, meta(sent.version))).rejects.toThrow(/изменилась/)
  })

  it('сброс возвращает исходные демоданные и убирает заявки клиента', async () => {
    const repo = createMockRepository(memory())
    await repo.saveDraft(ID, payload(), meta(0))
    await repo.reset({ emptyClient: true })
    expect(await repo.list('client')).toHaveLength(0)
    expect((await repo.list('bank')).length).toBeGreaterThan(0)
  })

  it('повреждённое хранилище даёт понятную ошибку, а не пустой список', async () => {
    const storage = memory()
    storage.setItem('credit-cabinet:v2:applications', '{oops')
    await expect(createMockRepository(storage).list('client')).rejects.toThrow(/повреждены/)
  })
})
