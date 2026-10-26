import { useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { demoActions, demoCompanies, type DemoRole } from '@/entities/demo'
import { launchScenario, scenarios } from '@/features/demo-scenarios'
import { DotField, useLinkProps } from '@/shared/ui'
import { SiteHeader } from '@/widgets/site-header'
import { CreditPath } from '../CreditPath'
import { HeroStage } from '../HeroStage'
import { Reveal } from '../Reveal'
import './LandingPage.scss'

const entries: { role: DemoRole; icon: string; title: string; text: string }[] = [
  { role: 'client', icon: 'К', title: 'Я предприниматель', text: 'Подам заявку и подпишу договор' },
  { role: 'bank', icon: 'С', title: 'Я сотрудник банка', text: 'Разберу очередь и приму решение' },
]

const advantages = [
  { n: '01', title: 'Понятная причина', text: 'Что именно не проходит и что поможет.' },
  { n: '02', title: 'Проверенные варианты', text: 'До двух вариантов суммы и срока, прошедших все правила.' },
  { n: '03', title: 'Один путь в заявке', text: 'Ответ клиента и решение сотрудника — в одном месте.' },
  { n: '04', title: 'Объяснимое решение', text: 'Решают правила банка, а не «чёрный ящик».' },
]

const compare = [
  ['Отказ', 'Статус без пояснений', 'Причины простым языком и что поможет'],
  ['Что дальше', 'Подавать заново наугад', 'До двух проверенных вариантов'],
  ['Ответ банку', 'Звонок или новая заявка', 'Ответ в той же заявке, сотрудник его видит'],
  ['Сотрудник', 'Данные в разных системах', 'Одна карточка: анкета, проверки, оценка, ответ клиента'],
  ['Деньги', 'Платёж без контекста', 'Платёж, переплата, покрытие покупки, стресс-тест потока'],
]

/** Условия продуктов из appsettings.json backend (LoanProducts); итоговые условия определяет банк. */
const products = [
  { name: 'Оборотный кредит', text: 'Закупка сырья и товара, кассовые разрывы', amount: [0.3, 10], term: [3, 24], rate: 20 },
  { name: 'Кредит на оборудование', text: 'Техника, станки и производственное оборудование', amount: [0.3, 30], term: [12, 60], rate: 19 },
  { name: 'Экспресс-кредит', text: 'Срочные нужды с минимумом документов', amount: [0.1, 3], term: [6, 36], rate: 23 },
]
const AMOUNT_MAX = 30
const TERM_MAX = 60

const rangeStyle = ([from, to]: number[], max: number) => ({ left: `${(from / max) * 100}%`, width: `${((to - from) / max) * 100}%` })
const fmt = (n: number) => String(n).replace('.', ',')

/** Диапазон продукта на общей шкале всех продуктов: ручки на границах, как у ползунка в анкете, и подписи краёв шкалы. */
function RangeBar({ range, max, unit }: { range: number[]; max: number; unit: string }) {
  return (
    <div className="landing__rangeBar" aria-hidden>
      <div className="landing__rangeTrack"><i style={rangeStyle(range, max)} /></div>
      <div className="landing__rangeScale"><span>0</span><span>{max} {unit}</span></div>
    </div>
  )
}

export function LandingPage() {
  const link = useLinkProps()
  const navigate = useNavigate()
  const enter = (role: DemoRole) => {
    demoActions.select({ role })
    void navigate('/demo')
  }
  const showScenarios = () => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById('scenarios')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <div className="landing">
      <SiteHeader />
      <main>
        <section className="landing__hero" aria-label="О продукте">
          <div className="landing__heroCard">
            <DotField />
            <div className="landing__heroText">
              <span className="landing__eyebrow">Кредитный кабинет предпринимателя</span>
              <h1>Не просто «отказ» — понятный путь к кредиту</h1>
              <p className="landing__lead">
                Навигатор показывает, что мешает одобрению, и предлагает проверенные варианты в той же заявке.
              </p>
              <div className="landing__ctas">
                <Button view="accent" size={56} {...link('/demo')}>Попробовать демо</Button>
                <Button view="secondary" size={56} href="#scenarios" onClick={(e: { preventDefault: () => void }) => { e.preventDefault(); showScenarios() }}>Посмотреть сценарии</Button>
              </div>
            </div>
            <HeroStage />
          </div>
          <ul className="landing__entry">
            {entries.map((e) => (
              <li key={e.role}>
                <button type="button" className="landing__entryCard" onClick={() => enter(e.role)}>
                  <span className="landing__entryIcon" aria-hidden>{e.icon}</span>
                  <span className="landing__entryText"><b>{e.title}</b><span>{e.text}</span></span>
                  <span className="landing__entryArrow" aria-hidden>→</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing__section" aria-labelledby="how">
          <Reveal><h2 id="how">Как проходит заявка</h2>
          <p className="landing__sub">Нажмите на этап — увидите, кто действует.</p>
          <CreditPath /></Reveal>
        </section>

        <section className="landing__section landing__section_alt" aria-labelledby="why">
          <h2 id="why">Что меняется для клиента и банка</h2>
          <ul className="landing__cards">
            {advantages.map((a, i) => (
              <li key={a.n}><Reveal delay={i * 90} className="landing__card">
                <span className="landing__num">{a.n}</span>
                <h3>{a.title}</h3>
                <p>{a.text}</p>
              </Reveal></li>
            ))}
          </ul>
        </section>

        <section className="landing__section" aria-labelledby="compare">
          <Reveal>
            <h2 id="compare">Обычный кредитный путь и Навигатор</h2>
            <p className="landing__sub">Одна и та же ситуация — два разных ответа клиенту.</p>
          </Reveal>
          <div className="landing__vs">
            <div className="landing__vsHead" aria-hidden>
              <span className="landing__vsHeadOld">Обычный путь</span>
              <span />
              <span className="landing__vsHeadNew">С Навигатором</span>
            </div>
            <ul className="landing__vsList">
              {compare.map(([topic, before, after], i) => (
                <li key={topic}>
                  <Reveal delay={i * 110} className="landing__vsRow">
                    <div className="landing__vsOld">
                      <span className="landing__vsMark landing__vsMark_no" aria-hidden>✕</span>
                      <span><span className="sr-only">Обычный путь: </span>{before}</span>
                    </div>
                    <span className="landing__vsTopic">{topic}</span>
                    <div className="landing__vsNew">
                      <span className="landing__vsMark landing__vsMark_yes" aria-hidden>✓</span>
                      <span><span className="sr-only">С Навигатором: </span>{after}</span>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="landing__section landing__section_alt" aria-labelledby="products">
          <h2 id="products">Кредитные продукты</h2>
          <ul className="landing__products">
            {products.map((p) => (
              <li key={p.name}><Reveal className="landing__product">
                <h3>{p.name}</h3>
                <p>{p.text}</p>
                <div className="landing__range">
                  <span>Сумма: {fmt(p.amount[0])}–{fmt(p.amount[1])} млн ₽</span>
                  <RangeBar range={p.amount} max={AMOUNT_MAX} unit="млн ₽" />
                </div>
                <div className="landing__range">
                  <span>Срок: {p.term[0]}–{p.term[1]} мес.</span>
                  <RangeBar range={p.term} max={TERM_MAX} unit="мес." />
                </div>
                <small>Ставка для расчёта {p.rate}% годовых</small>
              </Reveal></li>
            ))}
          </ul>
        </section>

        <section className="landing__section" id="scenarios" aria-labelledby="sc">
          <h2 id="sc">Демо-сценарии</h2>
          <p className="landing__sub">Помощник ведёт по шагам и сам отмечает выполненные.</p>
          <ul className="landing__scenarios">
            {scenarios.map((s, i) => {
              const company = demoCompanies.find((c) => c.inn === s.companyInn)
              return (
                <li key={s.id}><Reveal delay={i * 70} className="landing__scenario">
                  <span className="landing__letter" aria-hidden>{s.letter}</span>
                  <h3>{s.title}</h3>
                  <p>{s.result}</p>
                  <small>{company?.name} · {s.steps.filter((x) => !x.optional).length} шагов</small>
                  <Button view="secondary" size={40} onClick={() => void navigate(launchScenario(s, s.companyInn, s.steps[0].role))}>
                    Запустить сценарий {s.letter}
                  </Button>
                </Reveal></li>
              )
            })}
          </ul>
        </section>

        <section className="landing__final">
          <DotField color="rgba(255, 255, 255, 0.2)" />
          <h2>Пройдите кредитный путь сами</h2>
          <Button view="accent" size={56} {...link('/demo')}>Попробовать демо</Button>
        </section>
      </main>
      <footer className="landing__foot">
        Компании, заявки и выписки синтетические, условия продуктов демонстрационные.
      </footer>
    </div>
  )
}
