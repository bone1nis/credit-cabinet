import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { demoActions, demoCompanies, processStages, type DemoRole } from '@/entities/demo'
import { requiredSteps, scenarioRoute, scenarios } from '@/features/demo-scenarios'
import { DotField, useLinkProps } from '@/shared/ui'
import { SiteHeader } from '@/widgets/site-header'
import { CreditPath } from '../CreditPath'
import { HeroStage } from '../HeroStage'
import { Reveal } from '../Reveal'
import { Story } from '../Story'
import './LandingPage.scss'

const advantages = [
  { n: '01', title: 'Понятная причина вместо «отказано»', text: 'Карта решений называет, что именно не проходит — сумма, нагрузка, возраст бизнеса — и что можно сделать, а что не поможет.' },
  { n: '02', title: 'Только проверенные варианты', text: 'До двух вариантов суммы и срока, прошедших все правила продукта. Не «увеличьте срок» наугад, а условия, которые банк уже проверил.' },
  { n: '03', title: 'Один путь в одной заявке', text: 'Ответ клиента и решение сотрудника остаются в той же заявке: не нужны звонки, повторные анкеты и поиск, что было согласовано.' },
  { n: '04', title: 'Решение объяснимо и воспроизводимо', text: 'Кредитное решение принимают детерминированные правила, ИИ для основного пути не нужен. Сотрудник видит те же причины, что и клиент.' },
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
  { name: 'Оборотный кредит', short: 'Оборотный', text: 'Закупка сырья и товара, кассовые разрывы', amount: [0.3, 10], term: [3, 24], rate: 20 },
  { name: 'Кредит на оборудование', short: 'Оборудование', text: 'Техника, станки и производственное оборудование', amount: [0.3, 30], term: [12, 60], rate: 19 },
  { name: 'Экспресс-кредит', short: 'Экспресс', text: 'Срочные нужды с минимумом документов', amount: [0.1, 3], term: [6, 36], rate: 23 },
]
const AMOUNT_MAX = 30
const TERM_MAX = 60
const fmt = (n: number) => String(n).replace('.', ',')

const entries: { role: DemoRole; title: string }[] = [
  { role: 'client', title: 'Я предприниматель' },
  { role: 'bank', title: 'Я сотрудник банка' },
]

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function LandingPage() {
  const link = useLinkProps()
  const navigate = useNavigate()
  const [product, setProduct] = useState(1)
  const enter = (role: DemoRole) => {
    demoActions.select({ role })
    void navigate('/demo', { state: { role } })
  }
  /** Экран «Демо» с выбранным сценарием: его маршрут и кнопка запуска. */
  const openScenario = (id: string | undefined) => void navigate('/demo', { state: { scenario: id } })
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })

  return (
    <div className="landing">
      <SiteHeader />
      <main>
        <HeroStage>
          <span className="landing__eyebrow">Кредитный кабинет предпринимателя</span>
          <h1>Не просто «отказ» — понятный путь к&nbsp;кредиту</h1>
          <p className="landing__lead">
            Альфа.Навигатор показывает, что именно мешает одобрению, и предлагает проверенные варианты в той же заявке. Клиент понимает, что делать дальше, а сотрудник видит объяснение решения.
          </p>
          <div className="landing__ctas">
            <Button view="accent" size={56} {...link('/demo')}>Попробовать демо →</Button>
            <Button view="secondary" size={56} href="#scenarios" onClick={(e: { preventDefault: () => void }) => { e.preventDefault(); scrollTo('scenarios') }}>Посмотреть сценарии</Button>
          </div>
          <div className="landing__entry">
            {entries.map((e) => (
              <button key={e.role} type="button" className="landing__entryLink" onClick={() => enter(e.role)}>{e.title} →</button>
            ))}
          </div>
          <p className="landing__hint">Регистрация не нужна: выберите компанию и роль — пройдёте путь от заявки до выдачи. Данные синтетические.</p>
        </HeroStage>

        <Story />

        <section className="landing__section" aria-labelledby="how">
          <Reveal>
            <div className="landing__head">
              <h2 id="how">Как проходит заявка</h2>
              <p>Семь этапов реального процесса. Нажмите на этап — увидите, кто действует и что видно на экране.</p>
            </div>
            <CreditPath onCheck={(letter) => openScenario(scenarios.find((s) => s.letter === letter)?.id)} />
          </Reveal>
        </section>

        <section className="landing__section" aria-labelledby="why">
          <h2 id="why" className="landing__h2">Что меняется для клиента и банка</h2>
          <ul className="landing__changes">
            {advantages.map((a, i) => (
              <li key={a.n}>
                <Reveal delay={i * 70} className="landing__change">
                  <span className="landing__num">{a.n}</span>
                  <span><h3>{a.title}</h3><p>{a.text}</p></span>
                </Reveal>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing__section" aria-labelledby="compare">
          <Reveal>
            <div className="landing__head">
              <h2 id="compare">Обычный кредитный путь и Навигатор</h2>
              <p>Одна и та же ситуация — два разных ответа клиенту.</p>
            </div>
          </Reveal>
          <div className="landing__scroll" tabIndex={0} role="region" aria-label="Сравнение: обычный путь и Навигатор">
            <div className="landing__vs">
              <div className="landing__vsHead" aria-hidden>
                <span>Обычный путь</span><span /><span className="landing__vsHeadNew">С Навигатором</span>
              </div>
              <ul className="landing__vsList">
                {compare.map(([topic, before, after]) => (
                  <li key={topic} className="landing__vsRow">
                    <span className="sr-only">{topic}: </span>
                    <span className="landing__vsOld"><span className="sr-only">Обычный путь: </span>{before}</span>
                    <span className="landing__vsMid" aria-hidden><i className="landing__vsDash" /><i className="landing__vsLine" /><b>{topic}</b></span>
                    <span className="landing__vsNew"><span className="sr-only">С Навигатором: </span>{after}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="landing__section" aria-labelledby="products">
          <Reveal>
            <div className="landing__head">
              <h2 id="products">Кредитные продукты</h2>
              <p>Три продукта с демонстрационными условиями: итоговые условия определяет банк после проверки. На плоскости — диапазоны суммы и срока каждого продукта.</p>
            </div>
          </Reveal>
          <div className="landing__products">
            <div className="landing__plane" aria-hidden>
              <div className="landing__planeBox">
                {products.map((x, i) => (
                  <div key={x.name} className={`landing__planeRect${i === product ? ' landing__planeRect_on' : ''}`}
                    style={{ left: `${(x.term[0] / TERM_MAX) * 100}%`, width: `${((x.term[1] - x.term[0]) / TERM_MAX) * 100}%`, bottom: `${(x.amount[0] / AMOUNT_MAX) * 100}%`, height: `${((x.amount[1] - x.amount[0]) / AMOUNT_MAX) * 100}%` }}>
                    <span>{x.short}</span>
                  </div>
                ))}
                <span className="landing__axis landing__axis_y0">0</span><span className="landing__axis landing__axis_ymid">15</span><span className="landing__axis landing__axis_ymax">30 млн ₽</span>
                <span className="landing__axis landing__axis_xmid">30</span><span className="landing__axis landing__axis_xmax">60 мес.</span>
              </div>
            </div>
            <ul className="landing__productList">
              {products.map((x, i) => (
                <li key={x.name}>
                  <button type="button" className={`landing__productRow${i === product ? ' landing__productRow_on' : ''}`} aria-pressed={i === product}
                    onClick={() => setProduct(i)} onMouseEnter={() => setProduct(i)} onFocus={() => setProduct(i)}>
                    <span className="landing__productName">{x.name}</span>
                    <span className="landing__productRate">{x.rate}%</span>
                    <span className="landing__productText">{x.text}</span>
                    <span className="landing__productRange">Сумма {fmt(x.amount[0])}–{fmt(x.amount[1])} млн ₽ · срок {x.term[0]}–{x.term[1]} мес. · ставка для расчёта, годовых</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="landing__section" id="scenarios" aria-labelledby="sc">
          <Reveal>
            <div className="landing__head">
              <h2 id="sc">Демо-сценарии</h2>
              <p>Шесть сценариев на реальной логике приложения. Каждый ведёт плавающий помощник и отмечает шаги по вашим действиям.</p>
            </div>
          </Reveal>
          <ul className="landing__scenarios">
            {scenarios.map((s) => {
              const company = demoCompanies.find((c) => c.inn === s.companyInn)
              const route = scenarioRoute(s)
              const end = route[route.length - 1]
              return (
                <li key={s.id}>
                  <button type="button" className="landing__scenario" onClick={() => openScenario(s.id)}>
                    <span className="landing__letter" aria-hidden>{s.letter}</span>
                    <span className="landing__scenarioText">
                      <b><span className="sr-only">Сценарий {s.letter}: </span>{s.title}</b>
                      <small>Компания: {company?.name} · шагов: {requiredSteps(s)}</small>
                    </span>
                    <span className="landing__mini" aria-hidden>
                      {processStages.map((st, i) => <i key={st.name} className={i === end ? 'is-end' : route.includes(i) ? 'is-on' : undefined} />)}
                    </span>
                    <span className="sr-only">Маршрут: {route.map((i) => processStages[i].name).join(', ')}. Открыть на экране «Демо-сценарии».</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="landing__section landing__section_last" aria-labelledby="final">
          <div className="landing__final">
            <div className="landing__finalMain">
              <DotField color="rgba(255, 255, 255, 0.16)" />
              <h2 id="final">Пройдите кредитный путь сами</h2>
              <p>Выберите компанию и роль — предприниматель или сотрудник банка — и запустите сценарий.</p>
              <Button view="accent" size={56} {...link('/demo')}>Попробовать демо →</Button>
            </div>
            <p className="landing__finalNote">
              Демонстрационная версия: компании, заявки и выписки синтетические, условия продуктов демонстрационные. Кредитное решение принимают правила банка, ИИ в основном пути не участвует.
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}
