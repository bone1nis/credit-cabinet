import type { Scenario, ScenarioStep, StepContext } from './types'

export interface RunProgress {
  /** Все засчитанные шаги, включая выведенные из последующих. */
  done: string[]
  current: ScenarioStep | null
  currentIndex: number
  requiredDone: number
  requiredTotal: number
  percent: number
  finished: boolean
}

/**
 * Шаги засчитываются по реальным данным, один раз и навсегда. Если выполнен более поздний обязательный шаг,
 * предыдущие обязательные считаются пройденными: так сценарий не застревает после обновления страницы
 * или если пользователь прошёл путь быстрее подсказок. Необязательные шаги этим не засчитываются.
 */
export function evaluateRun(scenario: Scenario, ctx: StepContext): RunProgress {
  const done = new Set(ctx.done)
  for (const step of scenario.steps) {
    if (!done.has(step.id) && step.isDone({ ...ctx, done })) done.add(step.id)
  }
  let lastRequired = -1
  scenario.steps.forEach((s, i) => {
    if (!s.optional && done.has(s.id)) lastRequired = i
  })
  scenario.steps.forEach((s, i) => {
    if (!s.optional && i < lastRequired) done.add(s.id)
  })
  const required = scenario.steps.filter((s) => !s.optional)
  const requiredDone = required.filter((s) => done.has(s.id)).length
  const current = scenario.steps.find((s) => !done.has(s.id) && !s.optional) ?? scenario.steps.find((s) => !done.has(s.id)) ?? null
  const finished = requiredDone === required.length
  return {
    done: [...done],
    current: finished && current?.optional ? current : finished ? null : current,
    currentIndex: current ? scenario.steps.indexOf(current) : scenario.steps.length,
    requiredDone,
    requiredTotal: required.length,
    percent: Math.round((requiredDone / required.length) * 100),
    finished,
  }
}
