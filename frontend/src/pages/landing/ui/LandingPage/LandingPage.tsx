import { useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { demoCompanies } from '@/entities/demo'
import { launchScenario, scenarios } from '@/features/demo-scenarios'
import { useLinkProps } from '@/shared/ui'
import { SiteHeader } from '@/widgets/site-header'
import { CreditPath } from '../CreditPath'
import { HeroPreview } from '../HeroPreview'
import './LandingPage.scss'

const advantages = [
  { n: '01', title: 'Понятная причина вместо «отказано»', text: 'Карта решений называет, что именно не проходит — сумма, нагрузка, возраст бизнеса — и что можно сделать, а что не поможет.' },
  { n: '02', title: 'Только проверенные варианты', text: 'До двух вариантов суммы и срока, прошедших все правила продукта. Не «увеличьте срок» наугад, а условия, которые банк уже проверил.' },
  { n: '03', title: 'Один путь в одной заявке', text: 'Ответ клиента и решение сотрудника остаются в той же заявке: не нужны звонки, повторные анкеты и поиск, что было согласовано.' },
  { n: '04', title: 'Решение объяснимо и воспроизводимо', text: 'Кредитное решение принимают детерминированные правила, ИИ не нужен для основного пути. Сотрудник видит те же причины, что и клиент.' },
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

export function LandingPage() {
  const link = useLinkProps()
  const navigate = useNavigate()
  const showScenarios = () => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById('scenarios')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <div className="landing">
      <SiteHeader />
      <main>
        <section className="landing__hero">
          <div className="landing__heroIn">
            <div className="landing__heroText">
              <span className="landing__eyebrow">Кредитный кабинет предпринимателя</span>
              <h1>Не просто «отказ» — понятный путь к кредиту</h1>
              <p className="landing__lead">
                Альфа.Навигатор показывает, что именно мешает одобрению, и предлагает проверенные варианты в той же заявке. Клиент понимает, что делать дальше, а сотрудник видит объяснение решения.
              </p>
              <div className="landing__ctas">
                <Button view="accent" size={56} {...link('/demo')}>Попробовать демо</Button>
                <Button view="secondary" size={56} href="#scenarios" onClick={(e: { preventDefault: () => void }) => { e.preventDefault(); showScenarios() }}>Посмотреть сценарии</Button>
              </div>
              <p className="landing__hint">Регистрация не нужна: выберите компанию и роль — пройдёте путь от заявки до выдачи. Данные синтетические.</p>
            </div>
            <HeroPreview />
          </div>
        </section>

        <section className="landing__section" aria-labelledby="how">
          <h2 id="how">Как проходит заявка</h2>
          <p className="landing__sub">Семь этапов реального процесса. Нажмите на этап — увидите, кто действует и что видно на экране.</p>
          <CreditPath />
        </section>

        <section className="landing__section landing__section_alt" aria-labelledby="why">
          <h2 id="why">Что меняется для клиента и банка</h2>
          <ul className="landing__cards">
            {advantages.map((a) => (
              <li key={a.n} className="landing__card">
                <span className="landing__num">{a.n}</span>
                <h3>{a.title}</h3>
                <p>{a.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing__section" aria-labelledby="compare">
          <h2 id="compare">Обычный кредитный путь и Навигатор</h2>
          <div className="landing__compare" role="table" aria-label="Сравнение подходов">
            <div className="landing__row landing__row_head" role="row">
              <span role="columnheader">&nbsp;</span>
              <span role="columnheader">Обычный путь</span>
              <span role="columnheader">С Навигатором</span>
            </div>
            {compare.map(([topic, before, after]) => (
              <div key={topic} className="landing__row" role="row">
                <b role="rowheader">{topic}</b>
                <span className="landing__before" role="cell">{before}</span>
                <span className="landing__after" role="cell">{after}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="landing__section landing__section_alt" aria-labelledby="products">
          <h2 id="products">Кредитные продукты</h2>
          <p className="landing__sub">Три продукта с демонстрационными условиями: итоговые условия определяет банк после проверки.</p>
          <ul className="landing__products">
            {products.map((p) => (
              <li key={p.name} className="landing__product">
                <h3>{p.name}</h3>
                <p>{p.text}</p>
                <div className="landing__range">
                  <span>Сумма: {fmt(p.amount[0])}–{fmt(p.amount[1])} млн ₽</span>
                  <div className="landing__rangeTrack" aria-hidden><i style={rangeStyle(p.amount, AMOUNT_MAX)} /></div>
                </div>
                <div className="landing__range">
                  <span>Срок: {p.term[0]}–{p.term[1]} мес.</span>
                  <div className="landing__rangeTrack" aria-hidden><i style={rangeStyle(p.term, TERM_MAX)} /></div>
                </div>
                <small>Ставка для расчёта {p.rate}% годовых</small>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing__section" id="scenarios" aria-labelledby="sc">
          <h2 id="sc">Демо-сценарии</h2>
          <p className="landing__sub">Пять сценариев на реальной логике приложения. Каждый ведёт плавающий помощник и отмечает шаги по вашим действиям.</p>
          <ul className="landing__scenarios">
            {scenarios.map((s) => {
              const company = demoCompanies.find((c) => c.inn === s.companyInn)
              return (
                <li key={s.id} className="landing__scenario">
                  <span className="landing__letter" aria-hidden>{s.letter}</span>
                  <h3>{s.title}</h3>
                  <p>{s.summary}</p>
                  <small>Компания: {company?.name} · шагов: {s.steps.filter((x) => !x.optional).length}</small>
                  <Button view="secondary" size={40} onClick={() => void navigate(launchScenario(s, s.companyInn, s.steps[0].role))}>
                    Запустить сценарий {s.letter}
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="landing__final">
          <h2>Пройдите кредитный путь сами</h2>
          <p>Выберите демо-компанию и роль — предприниматель или сотрудник банка — и запустите сценарий.</p>
          <Button view="accent" size={56} {...link('/demo')}>Попробовать демо</Button>
        </section>
      </main>
      <footer className="landing__foot">
        Демонстрационная версия: компании, заявки и выписки синтетические, условия продуктов демонстрационные. Кредитное решение принимают правила банка, ИИ в основном пути не участвует.
      </footer>
    </div>
  )
}
