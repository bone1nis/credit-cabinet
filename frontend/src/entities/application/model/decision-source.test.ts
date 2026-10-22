import { describe, expect, it } from 'vitest'
import { decidedBySystem, decisionNoteTitle } from './decision-source'
import type { Application } from './types'

const history = (actor: string, to: Application['status']): Application['history'] => [
  { at: '2026-10-22T10:00:00Z', actor: 'Клиент', from: null, to: 'submitted', text: 'Заявка отправлена в банк' },
  { at: '2026-10-22T10:00:01Z', actor: 'Система (правила решения)', from: 'decision', to: 'decision', text: 'Проверка' },
  { at: '2026-10-22T10:00:02Z', actor, from: 'decision', to, text: 'Решение' },
]

describe('кто принял решение', () => {
  it('правила банка: актор «Система…» у записи, переведшей заявку в текущий статус', () => {
    const app = { status: 'declined', history: history('Система (правила решения)', 'declined') } as const
    expect(decidedBySystem(app)).toBe(true)
    expect(decisionNoteTitle(app)).not.toContain('Котова')
  })

  it('сотрудник: актор — имя аналитика', () => {
    const app = { status: 'counter_offer', history: history('Котова Мария', 'counter_offer') } as const
    expect(decidedBySystem(app)).toBe(false)
    expect(decisionNoteTitle(app)).toContain('Котова Мария')
  })

  it('записи без смены статуса и чужие статусы не считаются; без истории — не система', () => {
    expect(decidedBySystem({ status: 'approved', history: [] })).toBe(false)
    expect(decidedBySystem({ status: 'approved', history: history('Система (правила решения)', 'declined') })).toBe(false)
  })
})
