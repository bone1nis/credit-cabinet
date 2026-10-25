import { describe, expect, it } from 'vitest'
import type { Application } from '@/entities/application'
import type { DemoRun } from '@/entities/demo'
import { evaluateRun } from './evaluate'
import { applicationIdFromPath, findScenario, scenarios } from './scenarios'

const run: DemoRun = { scenarioId: 'approved', companyInn: '7715432109', role: 'client', startedAt: '2026-10-26T00:00:00Z', applicationId: null, done: [], collapsed: false, prefill: true }
const app = (status: Application['status'], extra: Partial<Application> = {}) => ({ id: 'a1', status, ...extra }) as Application
const ctx = (path: string, a?: Application, done: string[] = []) => ({ path, app: a, run, done: new Set(done) })

describe('evaluateRun', () => {
  const a = findScenario('approved')!

  it('не засчитывает шаги без действий', () => {
    const p = evaluateRun(a, ctx('/client'))
    expect(p.done).toEqual([])
    expect(p.current?.id).toBe('product')
    expect(p.percent).toBe(0)
  })

  it('засчитывает шаг по маршруту и по статусу заявки', () => {
    expect(evaluateRun(a, ctx('/client/new')).current?.id).toBe('product')
    expect(evaluateRun(a, ctx('/client/applications/a1/edit')).current?.id).toBe('submit')
    const p = evaluateRun(a, ctx('/client/applications/a1', app('scoring')))
    expect(p.done).toContain('submit')
    expect(p.current?.id).toBe('decision')
  })

  it('более поздний шаг засчитывает предыдущие обязательные, но не необязательные', () => {
    const p = evaluateRun(a, ctx('/client/applications/a1', app('issued')))
    expect(p.finished).toBe(true)
    expect(p.done).toEqual(expect.arrayContaining(['product', 'submit', 'decision', 'accept', 'issued']))
    expect(p.done).not.toContain('bank-view')
    expect(p.current?.id).toBe('bank-view')
  })

  it('отмеченные раньше шаги остаются отмеченными, когда пользователь ушёл с экрана', () => {
    const p = evaluateRun(a, ctx('/client', undefined, ['product']))
    expect(p.done).toEqual(['product'])
  })

  it('сценарий C проходит обе роли по статусам и ответу клиента', () => {
    const c = findScenario('alternatives')!
    const waiting = evaluateRun(c, ctx('/client/applications/a1', app('manual_review')))
    expect(waiting.current?.id).toBe('pick')
    const picked = evaluateRun(c, ctx('/bank/applications/a1', app('manual_review', { navigator: { response: { kind: 'select' } } as Application['navigator'] })))
    expect(picked.done).toEqual(expect.arrayContaining(['pick', 'bank-open']))
    expect(picked.current?.id).toBe('bank-offer')
  })

  it('сценарий E: решение засчитывается только после открытия заявки на ручной проверке', () => {
    const e = findScenario('staff')!
    expect(evaluateRun(e, ctx('/bank/applications/a1', app('counter_offer'))).done).not.toContain('decide')
    const p = evaluateRun(e, ctx('/bank/applications/a1', app('counter_offer'), ['queue', 'open']))
    expect(p.done).toContain('decide')
    expect(p.finished).toBe(true)
  })
})

describe('applicationIdFromPath', () => {
  it('привязывается к черновику клиента только на странице редактирования', () => {
    const a = findScenario('approved')!
    expect(applicationIdFromPath(a, '/client/applications/x1/edit')).toBe('x1')
    expect(applicationIdFromPath(a, '/client/applications/x1')).toBeNull()
    expect(applicationIdFromPath(a, '/bank/applications/x1')).toBeNull()
  })
  it('сотрудник привязывает открытую заявку', () => {
    expect(applicationIdFromPath(findScenario('staff')!, '/bank/applications/x2')).toBe('x2')
  })
  it('у каждого сценария есть уникальный id и обязательные шаги', () => {
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length)
    for (const s of scenarios) expect(s.steps.some((st) => !st.optional)).toBe(true)
  })
})
