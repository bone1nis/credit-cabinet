import { useEffect, useMemo } from 'react'
import { useLocation } from 'react-router'
import { useApplication } from '@/entities/application'
import { demoActions, findDemoCompany, useDemoRun, type DemoRole } from '@/entities/demo'
import { applicationIdFromPath, evaluateRun, findScenario } from '@/features/demo-scenarios'

const POLL_MS = 3000

/** Роль определяется кабинетом, в котором находится пользователь. */
export const roleOfPath = (path: string): DemoRole | null =>
  path.startsWith('/bank') ? 'bank' : path.startsWith('/client') ? 'client' : null

/**
 * Состояние гида: следит за маршрутом и заявкой запуска и сохраняет засчитанные шаги.
 * Прогресс меняют только реальные данные — ни одной кнопки «Далее» нет.
 */
export function useDemoGuide() {
  const { pathname } = useLocation()
  const run = useDemoRun()
  const scenario = findScenario(run?.scenarioId)
  const doneKey = run?.done.join(',') ?? ''

  // Привязка заявки: новый черновик клиента или (в сценарии сотрудника) открытая заявка, пока она не засчитана.
  useEffect(() => {
    if (!run || !scenario) return
    const id = applicationIdFromPath(scenario, pathname)
    if (!id || id === run.applicationId) return
    const locked = scenario.bind === 'client-draft' ? run.applicationId !== null : run.done.includes('open')
    if (!locked) demoActions.bind(id)
  }, [pathname, run, scenario])

  const { application } = useApplication(run?.applicationId ?? undefined, { pollMs: POLL_MS, pollWhile: () => true })

  const progress = useMemo(
    () => (run && scenario ? evaluateRun(scenario, { path: pathname, app: application, run, done: new Set(run.done) }) : null),
    // run.done входит через doneKey: объект run меняется и при сворачивании панели.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scenario, pathname, application, run?.applicationId, doneKey],
  )

  const progressDone = progress?.done.join(',') ?? ''
  useEffect(() => {
    if (progress && progressDone !== doneKey) demoActions.markDone(progress.done)
  }, [progress, progressDone, doneKey])

  return {
    run,
    scenario,
    progress,
    application,
    pathname,
    activeRole: roleOfPath(pathname),
    company: findDemoCompany(run?.companyInn),
  }
}
