import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { demoActions, demoCompanies, findDemoCompany, processStages, useDemoRun, useDemoSelection, type DemoRole } from '@/entities/demo'
import { findScenario, launchFree, launchScenario, requiredSteps, scenarioActors, scenarioRoute, scenarios, type Scenario } from '@/features/demo-scenarios'
import { useReducedMotion } from '@/shared/lib'
import { SiteHeader } from '@/widgets/site-header'
import { FreeScenario } from '../FreeScenario'
import { ProcessRoutes } from '../ProcessRoutes'
import './DemoPage.scss'

type RoleFilter = 'all' | DemoRole
const roleFilters: { id: RoleFilter; title: string }[] = [
  { id: 'all', title: 'Все' },
  { id: 'client', title: 'Предприниматель' },
  { id: 'bank', title: 'Сотрудник' },
]
const actorsText = { client: 'Предприниматель', bank: 'Сотрудник', both: 'Обе роли' } as const
/** Сколько длится дорисовка маршрута перед переходом (как в v6). */
const LAUNCH_MS = 820

const shortName = (name: string) => name.replace(/^ООО\s+/, '').replace(/[«»]/g, '')
const companyOf = (s: Scenario) => findDemoCompany(s.companyInn)

/** Состояние, с которым на экран приходят с лендинга: выбранная роль или сценарий. */
interface EntryState { role?: DemoRole; scenario?: string }

export function DemoPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const entry = (location.state ?? {}) as EntryState
  const reduced = useReducedMotion()
  const run = useDemoRun()
  const { companyInn } = useDemoSelection()
  const company = findDemoCompany(companyInn)

  const [roleFilter, setRoleFilter] = useState<RoleFilter>(entry.role ?? 'all')
  const [selectedId, setSelectedId] = useState<string | null>(() => findScenario(entry.scenario)?.id ?? null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [launchingId, setLaunchingId] = useState<string | null>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  // Сценарий с лендинга: выбираем его компанию, чтобы сразу показать запуск.
  const entryScenario = findScenario(entry.scenario)
  useEffect(() => {
    if (entryScenario) demoActions.select({ companyInn: entryScenario.companyInn })
  }, [entryScenario])

  const matchesRole = (s: Scenario) => roleFilter === 'all' || scenarioActors(s) === 'both' || scenarioActors(s) === roleFilter
  const isVisible = (s: Scenario) => (!company || s.companyInn === company.inn) && matchesRole(s)
  // Выбранный сценарий должен воспроизводиться на выбранной компании; иначе — первый сценарий компании (подходящий по роли — первым).
  const explicit = findScenario(selectedId)
  const ofCompany = company ? scenarios.filter((s) => s.companyInn === company.inn).sort((a, b) => Number(matchesRole(b)) - Number(matchesRole(a))) : []
  const selected = explicit && (!company || explicit.companyInn === company.inn) ? explicit : ofCompany[0] ?? null
  const focusId = launchingId ?? hoverId ?? selected?.id ?? null

  const select = (s: Scenario) => {
    setSelectedId(s.id)
    if (s.companyInn !== company?.inn) demoActions.select({ companyInn: s.companyInn })
  }
  const pickCompany = (inn: string | null) => demoActions.select({ companyInn: inn })
  const pickRole = (id: RoleFilter) => {
    setRoleFilter(id)
    if (id !== 'all') demoActions.select({ role: id })
  }

  const launch = (s: Scenario) => {
    if (launchingId) return
    const go = () => void navigate(launchScenario(s, s.companyInn, s.steps[0].role))
    if (reduced) return go()
    setLaunchingId(s.id)
    timer.current = window.setTimeout(go, LAUNCH_MS)
  }
  const runScenario = findScenario(run?.scenarioId)

  return (
    <div className="demo-page">
      <SiteHeader />
      <main className="demo-page__main">
        <div className="demo-page__intro">
          <h1><span className="demo-page__eyebrow">Демо-сценарии</span>{' '}Шесть маршрутов через одни и те же этапы</h1>
          <p>Каждый сценарий — свой путь по карте процесса. Выберите компанию или роль, наведите на сценарий — увидите его маршрут. Помощник в кабинете отметит каждый шаг сам — по реальному состоянию заявки.</p>
        </div>

        {run && (
          <div className="demo-page__active" role="status">
            <span>
              {runScenario
                ? `Сценарий ${runScenario.letter} запущен — помощник ждёт вашего действия.`
                : `Свободный сценарий: заявка за ${findDemoCompany(run.companyInn)?.name ?? 'компанию'}.`}
            </span>
            <Button view="secondary" size={40} onClick={() => demoActions.stop()}>Остановить сценарий</Button>
          </div>
        )}

        <div className="demo-page__filters">
          <span className="demo-page__filterLabel" id="demo-filter-company">Компания</span>
          <div className="demo-page__chips" role="group" aria-labelledby="demo-filter-company">
            <button type="button" className="demo-page__chip" aria-pressed={!company} onClick={() => pickCompany(null)}>Все</button>
            {demoCompanies.map((c) => (
              <button key={c.inn} type="button" className="demo-page__chip" aria-pressed={c.inn === company?.inn} onClick={() => pickCompany(c.inn)}>{shortName(c.name)}</button>
            ))}
          </div>
          <span className="demo-page__filterLabel demo-page__filterLabel_role" id="demo-filter-role">Роль</span>
          <div className="demo-page__chips" role="group" aria-labelledby="demo-filter-role">
            {roleFilters.map((r) => (
              <button key={r.id} type="button" className="demo-page__chip" aria-pressed={roleFilter === r.id} onClick={() => pickRole(r.id)}>{r.title}</button>
            ))}
          </div>
        </div>

        <ProcessRoutes scenarios={scenarios} focusId={focusId} launchingId={launchingId} isVisible={isVisible} />

        <section className="demo-page__pick" aria-labelledby="demo-scenarios">
          <h2 id="demo-scenarios" className="sr-only">Сценарии</h2>
          <ul className="demo-page__list" onMouseLeave={() => setHoverId(null)}>
            {scenarios.map((s) => {
              const on = s.id === selected?.id
              return (
                <li key={s.id}>
                  <button type="button" className={`demo-page__item${on ? ' demo-page__item_on' : ''}${isVisible(s) ? '' : ' demo-page__item_dim'}`} aria-pressed={on}
                    onClick={() => select(s)} onMouseEnter={() => setHoverId(s.id)} onFocus={() => setHoverId(s.id)} onBlur={() => setHoverId(null)}>
                    <span className="demo-page__letter" aria-hidden>{s.letter}</span>
                    <span className="demo-page__itemText">
                      <b><span className="sr-only">Сценарий {s.letter}: </span>{s.title}</b>
                      <small>{companyOf(s)?.name} · шагов: {requiredSteps(s)}</small>
                    </span>
                    <span className="demo-page__actors">{actorsText[scenarioActors(s)]}</span>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="demo-page__card">
            {selected ? (
              <div className="demo-page__cardBody" key={selected.id}>
                <div className="demo-page__cardHead">
                  <span className="demo-page__bigLetter" aria-hidden>{selected.letter}</span>
                  <span className="demo-page__actors">{actorsText[scenarioActors(selected)]}</span>
                </div>
                <h3>{selected.title}</h3>
                <p className="demo-page__summary">{selected.summary}</p>
                <p className="demo-page__route">
                  <span>Маршрут:</span> {scenarioRoute(selected).map((i) => processStages[i].name).join(' → ')} · <span>итог:</span> {selected.outcome}
                </p>
                <div className="demo-page__facts">
                  <div><span>Компания</span><b>{companyOf(selected)?.name}</b></div>
                  <div>
                    <span>Шагов: {requiredSteps(selected)}</span>
                    <i className="demo-page__dots" aria-hidden>{Array.from({ length: requiredSteps(selected) }, (_, k) => <i key={k} />)}</i>
                  </div>
                </div>
                {run?.scenarioId === selected.id && <p className="demo-page__note">Сценарий уже идёт: запуск начнёт его заново.</p>}
                <Button view="accent" size={56} className="demo-page__launch" onClick={() => launch(selected)} disabled={Boolean(launchingId) && launchingId !== selected.id}>
                  {launchingId === selected.id ? 'Строим маршрут…' : `Запустить сценарий ${selected.letter} →`}
                </Button>
              </div>
            ) : (
              <p className="demo-page__empty">
                Сначала выберите компанию или сценарий в списке — здесь появятся его описание, маршрут и запуск.
              </p>
            )}
          </div>
        </section>

        <FreeScenario initialInn={company?.inn ?? null} onStart={(inn) => void navigate(launchFree(inn))} />
      </main>
    </div>
  )
}
