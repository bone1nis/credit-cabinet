import { demoActions, type DemoRole } from '@/entities/demo'
import type { Scenario } from './types'

/** Запускает сценарий заново (отметки шагов сбрасываются) и возвращает экран, с которого он начинается. */
export function launchScenario(scenario: Scenario, companyInn: string, role: DemoRole): string {
  const first = scenario.steps[0]
  demoActions.start(scenario.id, companyInn, role, scenario.bind === 'client-draft')
  return first.role === 'bank' ? '/bank' : '/client/new'
}
