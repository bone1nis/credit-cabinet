import { processStages } from '@/entities/demo'
import type { Scenario, ScenarioStep } from './types'

/** Этапы процесса (индексы в `processStages`), которые проходит заявка на шаге сценария. */
function stagesOfStep(step: ScenarioStep, scenario: Scenario): number[] {
  switch (step.id) {
    case 'product':
    case 'submit':
      return [0]
    case 'decision':
      // Автоматическое решение: одобрение и отказ — «Решение»; ручная проверка и другие условия — «Карта решений».
      return [1, scenario.expectedStatuses.some((s) => s === 'approved' || s === 'declined') ? 2 : 3]
    case 'reasons':
      return [2]
    case 'open':
      // Сотрудник открывает заявку, уже прошедшую правила, и смотрит карту решений.
      return [1, 3]
    case 'pick':
    case 'not-suitable':
      return [4]
    case 'bank-open':
    case 'bank-offer':
    case 'bank-sees':
    case 'decide':
      return [5]
    case 'accept':
    case 'issued':
      return [6]
    default:
      return []
  }
}

/**
 * Маршрут сценария по семи этапам процесса — из его обязательных шагов (необязательные «посмотрите глазами…» не входят).
 * Этапы идут по порядку процесса и не повторяются.
 */
export function scenarioRoute(scenario: Scenario): number[] {
  const set = new Set<number>()
  for (const step of scenario.steps) {
    if (step.optional) continue
    for (const stage of stagesOfStep(step, scenario)) set.add(stage)
  }
  return [...set].filter((i) => i >= 0 && i < processStages.length).sort((a, b) => a - b)
}

/** Кто действует в сценарии: только клиент, только сотрудник или обе роли (по обязательным шагам). */
export function scenarioActors(scenario: Scenario): 'client' | 'bank' | 'both' {
  const roles = new Set(scenario.steps.filter((s) => !s.optional).map((s) => s.role))
  return roles.size > 1 ? 'both' : roles.has('bank') ? 'bank' : 'client'
}

/** Число обязательных шагов (как в прогрессе помощника). */
export const requiredSteps = (scenario: Scenario) => scenario.steps.filter((s) => !s.optional).length
