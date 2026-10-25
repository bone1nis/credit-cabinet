import { useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { demoActions, demoCompanies, findDemoCompany, useDemoRun, useDemoSelection, type DemoCompany, type DemoRole } from '@/entities/demo'
import { launchScenario, scenarios, type Scenario } from '@/features/demo-scenarios'
import { rubShort } from '@/shared/lib'
import { useLinkProps } from '@/shared/ui'
import { SiteHeader } from '@/widgets/site-header'
import './DemoPage.scss'

const roles: { id: DemoRole; title: string; text: string; home: string }[] = [
  { id: 'client', title: 'Предприниматель', text: 'Подаёте заявку, смотрите решение и варианты, принимаете условия и подписываете договор.', home: '/client' },
  { id: 'bank', title: 'Сотрудник банка', text: 'Разбираете очередь, видите объяснение решения и ответ клиента, принимаете решение.', home: '/bank' },
]
const roleName = { client: 'Клиент', bank: 'Сотрудник' } as const

const pct = (n: number) => `${Math.round(n)}%`

function CompanyCard({ company, selected, onSelect }: { company: DemoCompany; selected: boolean; onSelect: () => void }) {
  const margin = ((company.revenue - company.expenses) / company.revenue) * 100
  return (
    <li>
      <button type="button" className={`demo-page__company${selected ? ' demo-page__company_on' : ''}`} aria-pressed={selected} onClick={onSelect}>
        <span className="demo-page__companyHead">
          <b>{company.name}</b>
        </span>
        <span className="demo-page__industry">{company.industry}</span>
        <span className="demo-page__about">{company.about}</span>
        <span className="demo-page__metrics">
          <span><i>Выручка за год</i><b>{rubShort(company.revenue)}</b></span>
          <span><i>Запрос</i><b>{rubShort(company.amount)} · {company.term} мес.</b></span>
        </span>
        <span className="demo-page__margin" aria-label={`Расходы ${pct(100 - margin)} выручки, остаётся ${pct(margin)}`}>
          <span className="demo-page__marginBar"><i style={{ width: `${100 - margin}%` }} /></span>
          <small>Расходы {pct(100 - margin)} выручки · запрос = {pct((company.amount / company.revenue) * 100)} выручки</small>
        </span>
        <span className="demo-page__traits">
          {company.traits.map((t) => <em key={t}>{t}</em>)}
        </span>
      </button>
    </li>
  )
}

function ScenarioCard({ scenario, company, role, active, onStart, onRecommended }: {
  scenario: Scenario
  company: DemoCompany
  role: DemoRole
  active: boolean
  onStart: () => void
  onRecommended: () => void
}) {
  const recommended = findDemoCompany(scenario.companyInn)
  const matches = scenario.companyInn === company.inn
  const startsWith = scenario.steps[0].role
  return (
    <li className={`demo-page__scenario${active ? ' demo-page__scenario_active' : ''}`} id={`scenario-${scenario.id}`}>
      <div className="demo-page__scenarioHead">
        <span className="demo-page__letter" aria-hidden>{scenario.letter}</span>
        <h3>{scenario.title}</h3>
      </div>
      <p>{scenario.summary}</p>
      <ul className="demo-page__shows">
        {scenario.shows.map((s) => <li key={s}>{s}</li>)}
      </ul>
      <ol className="demo-page__steps" aria-label="Шаги сценария">
        {scenario.steps.map((s) => (
          <li key={s.id} className={s.optional ? 'demo-page__stepOpt' : undefined}>
            <span className={`demo-page__who demo-page__who_${s.role}`}>{roleName[s.role]}</span> {s.title}{s.optional ? ' (по желанию)' : ''}
          </li>
        ))}
      </ol>
      <dl className="demo-page__meta">
        <div><dt>Роли</dt><dd>{scenario.roles.map((r) => roleName[r]).join(' и ')}</dd></div>
        <div><dt>Начинает</dt><dd>{roleName[startsWith]}{startsWith !== role ? ' — переключитесь по подсказке' : ''}</dd></div>
        <div><dt>Рекомендуем</dt><dd>{recommended?.name}</dd></div>
        <div><dt>Результат</dt><dd>{scenario.result}</dd></div>
      </dl>
      {!matches && <p className="demo-page__warn">Для «{company.name}» исход может отличаться от описания.</p>}
      <div className="demo-page__actions">
        <Button view="accent" size={40} onClick={onStart} aria-label={`${active ? 'Начать заново' : 'Запустить'} сценарий ${scenario.letter}: ${scenario.title}`}>{active ? 'Начать заново' : `Запустить с «${company.name.replace(/^ООО «|»$/g, '')}»`}</Button>
        {!matches && <Button view="secondary" size={40} onClick={onRecommended} aria-label={`Сценарий ${scenario.letter} с рекомендуемой компанией`}>С рекомендуемой компанией</Button>}
      </div>
    </li>
  )
}

export function DemoPage() {
  const navigate = useNavigate()
  const link = useLinkProps()
  const run = useDemoRun()
  const { companyInn, role } = useDemoSelection()
  const company = findDemoCompany(companyInn) ?? demoCompanies[0]
  // Сценарии, которые начинаются за выбранную роль, показываем первыми.
  const sorted = [...scenarios].sort((a, b) => Number(b.steps[0].role === role) - Number(a.steps[0].role === role))
  const start = (s: Scenario, inn: string) => void navigate(launchScenario(s, inn, role))

  return (
    <div className="demo-page">
      <SiteHeader />
      <main className="demo-page__main">
        <div className="demo-page__intro">
          <h1>Демо-сценарии</h1>
          <p>Три шага: выберите компанию, роль и сценарий. Помощник в правом нижнем углу подскажет действия и отметит каждый выполненный шаг сам — по реальному состоянию заявки.</p>
        </div>

        {run && (
          <div className="demo-page__active" role="status">
            <span>Сценарий {scenarios.find((s) => s.id === run.scenarioId)?.letter} запущен — помощник ждёт вашего действия.</span>
            <Button view="secondary" size={40} onClick={() => demoActions.stop()}>Остановить сценарий</Button>
          </div>
        )}

        <section aria-labelledby="demo-company">
          <h2 id="demo-company"><span>1</span> Компания</h2>
          <ul className="demo-page__companies">
            {demoCompanies.map((c) => (
              <CompanyCard key={c.inn} company={c} selected={c.inn === company.inn} onSelect={() => demoActions.select({ companyInn: c.inn })} />
            ))}
          </ul>
          <p className="demo-page__note">Запрос выбранной компании: {company.what.toLowerCase()}. Результат зависит от сценария — выберите его ниже.</p>
        </section>

        <section aria-labelledby="demo-role">
          <h2 id="demo-role"><span>2</span> Роль</h2>
          <div className="demo-page__roles" role="group" aria-label="За кого проходите сценарий">
            {roles.map((r) => (
              <button key={r.id} type="button" className={`demo-page__role${role === r.id ? ' demo-page__role_on' : ''}`} aria-pressed={role === r.id} onClick={() => demoActions.select({ role: r.id })}>
                <b>{r.title}</b>
                <span>{r.text}</span>
              </button>
            ))}
          </div>
          <p className="demo-page__note">Роль можно менять по ходу сценария: в верхней панели кабинета или кнопкой в помощнике. Прогресс сохраняется.</p>
        </section>

        <section aria-labelledby="demo-scenarios">
          <h2 id="demo-scenarios"><span>3</span> Сценарий</h2>
          <ul className="demo-page__scenarios">
            {sorted.map((s) => (
              <ScenarioCard
                key={s.id}
                scenario={s}
                company={company}
                role={role}
                active={run?.scenarioId === s.id}
                onStart={() => start(s, company.inn)}
                onRecommended={() => { demoActions.select({ companyInn: s.companyInn }); start(s, s.companyInn) }}
              />
            ))}
          </ul>
        </section>

        <section className="demo-page__free" aria-labelledby="demo-free">
          <h2 id="demo-free">Без сценария</h2>
          <p>Откройте кабинет и пройдите путь самостоятельно.</p>
          <div className="demo-page__actions">
            <Button view="secondary" size={40} {...link('/client')}>Кабинет клиента</Button>
            <Button view="secondary" size={40} {...link('/bank')}>Кабинет сотрудника</Button>
          </div>
        </section>
      </main>
    </div>
  )
}
