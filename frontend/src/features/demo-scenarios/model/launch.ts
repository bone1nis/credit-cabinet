import { demoActions, type DemoRole } from '@/entities/demo'
import type { Scenario } from './types'

/** Запускает сценарий заново (отметки шагов сбрасываются) и возвращает экран, с которого он начинается. */
export function launchScenario(scenario: Scenario, companyInn: string, role: DemoRole): string {
  const first = scenario.steps[0]
  demoActions.start(scenario.id, companyInn, role, scenario.bind === 'client-draft')
  return first.role === 'bank' ? '/bank' : '/client/new'
}

/** Идентификатор запуска без готового маршрута: помощник не показывается, данные компании подставляются в заявку. */
export const FREE_RUN = 'free'

/** «Свободный сценарий»: клиент оформляет заявку за выбранную компанию сам; исход определяют правила банка. */
export function launchFree(companyInn: string): string {
  demoActions.start(FREE_RUN, companyInn, 'client', true)
  return '/client/new'
}
