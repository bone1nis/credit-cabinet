import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { demoCompanies, type DemoCompany } from '@/entities/demo'
import { rubShort } from '@/shared/lib'
import { useLinkProps } from '@/shared/ui'
import './FreeScenario.scss'

const pct = (n: number) => `${Math.round(n)}%`
const spend = (c: DemoCompany) => (c.expenses / c.revenue) * 100
const spendText = (c: DemoCompany) => `Расходы ${pct(spend(c))} выручки · запрос = ${pct((c.amount / c.revenue) * 100)} выручки`
const request = (c: DemoCompany) => `${rubShort(c.amount)} · ${c.term} мес.`
/** Название без формы собственности и кавычек: «ООО «Пекарня Восход»» → «Пекарня Восход» (склонение не делаем). */
const shortName = (c: DemoCompany) => c.name.replace(/^ООО\s+/, '').replace(/[«»]/g, '')

/** «Свободный сценарий»: компания выбирается радиокнопками, дальше — обычный процесс без готового маршрута. */
export function FreeScenario({ initialInn, onStart }: { initialInn: string | null; onStart: (inn: string) => void }) {
  const link = useLinkProps()
  const [inn, setInn] = useState(initialInn ?? demoCompanies[0].inn)
  const company = demoCompanies.find((c) => c.inn === inn) ?? demoCompanies[0]
  const rows: [string, string][] = [
    ['Компания', company.name],
    ['Отрасль', company.industry],
    ['Выручка за год', rubShort(company.revenue)],
    ['Запрос', request(company)],
    ['Расходы', spendText(company)],
    ['Особенности', company.traits.join(' · ')],
  ]

  return (
    <section className="free-scenario" aria-labelledby="demo-free">
      <div className="free-scenario__head">
        <div>
          <span className="free-scenario__eyebrow">Свободный сценарий</span>
          <h2 id="demo-free">Пройдите процесс сами</h2>
        </div>
        <p>Без готового маршрута: выберите компанию, оформите заявку и посмотрите, что ответят правила банка. Данные компании подставятся в заявку.</p>
      </div>

      <h3 className="free-scenario__step"><span aria-hidden>1</span> Выберите компанию</h3>
      <div className="free-scenario__companies" role="radiogroup" aria-label="Компания для свободного сценария">
        {demoCompanies.map((c) => (
          <label key={c.inn} className={`free-scenario__company${c.inn === inn ? ' free-scenario__company_on' : ''}`}>
            <input type="radio" name="free-company" className="free-scenario__radio" value={c.inn} checked={c.inn === inn} onChange={() => setInn(c.inn)} />
            <span className="free-scenario__companyHead">
              <span><b>{c.name}</b><small>{c.industry}</small></span>
              <i className="free-scenario__mark" aria-hidden />
            </span>
            <span className="free-scenario__about">{c.about}</span>
            <span className="free-scenario__metrics">
              <span><small>Выручка за год</small><b>{rubShort(c.revenue)}</b></span>
              <span><small>Запрос</small><b>{request(c)}</b></span>
            </span>
            <span className="free-scenario__bar">
              <span className="free-scenario__barTrack" aria-hidden><i style={{ width: `${spend(c)}%` }} /></span>
              <small>{spendText(c)}</small>
            </span>
            <span className="free-scenario__traits">{c.traits.map((t) => <em key={t}>{t}</em>)}</span>
          </label>
        ))}
      </div>

      <h3 className="free-scenario__step"><span aria-hidden>2</span> Исходные данные и запуск</h3>
      <div className="free-scenario__panel">
        <dl className="free-scenario__rows">
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <div className="free-scenario__start">
          <p>Дальше — обычный процесс: выбор продукта, форма заявки, проверка правилами банка. Исход определяет backend по правилам продукта.</p>
          <p className={`free-scenario__outcome free-scenario__outcome_${company.outcome.tone}`}>
            <b>Ожидаемый исход: {company.outcome.label.toLowerCase()}.</b> {company.outcome.why}
          </p>
          <Button view="accent" size={48} onClick={() => onStart(company.inn)}>Оформить заявку: {shortName(company)}</Button>
          <p className="free-scenario__cabinets">
            Или откройте кабинет без компании:{' '}
            <a className="free-scenario__link" {...link('/client')}>Кабинет клиента</a>{' · '}
            <a className="free-scenario__link" {...link('/bank')}>Кабинет сотрудника</a>
          </p>
        </div>
      </div>
    </section>
  )
}
