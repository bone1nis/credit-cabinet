import { describe, expect, it } from 'vitest'
import { findScenario, scenarios } from './scenarios'
import { requiredSteps, scenarioActors, scenarioRoute } from './route'

const route = (id: string) => scenarioRoute(findScenario(id)!)

describe('scenarioRoute', () => {
  it('строит маршрут по обязательным шагам сценария', () => {
    expect(route('approved')).toEqual([0, 1, 2, 6])
    expect(route('declined')).toEqual([0, 1, 2])
    expect(route('alternatives')).toEqual([0, 1, 3, 4, 5, 6])
    expect(route('client-declines')).toEqual([0, 1, 3, 4, 5])
    expect(route('staff')).toEqual([1, 3, 5])
    expect(route('counter-offer')).toEqual([0, 1, 3, 6])
  })

  it('у каждого сценария маршрут минимум из двух этапов по возрастанию', () => {
    for (const s of scenarios) {
      const r = scenarioRoute(s)
      expect(r.length, s.id).toBeGreaterThanOrEqual(2)
      expect([...r].sort((a, b) => a - b)).toEqual(r)
    }
  })

  it('роли и число шагов — по обязательным шагам', () => {
    expect(scenarioActors(findScenario('approved')!)).toBe('client')
    expect(scenarioActors(findScenario('alternatives')!)).toBe('both')
    expect(scenarioActors(findScenario('staff')!)).toBe('bank')
    expect(requiredSteps(findScenario('alternatives')!)).toBe(8)
  })
})
