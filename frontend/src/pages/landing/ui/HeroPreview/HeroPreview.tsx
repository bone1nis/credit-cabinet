import { useState } from 'react'
import './HeroPreview.scss'

/**
 * Превью карты решений на данных демо-заявки «Пекарня Восход» (docs/product.md): запрошенные условия и проверенный
 * вариант. Порог нагрузки 35% — правило банка (DecisionRules.MaxDebtLoad). Значения демонстрационные.
 */
const views = {
  requested: {
    tab: 'Как запросили',
    amount: '4,5 млн ₽',
    term: '36 мес.',
    load: 48,
    verdict: 'Не проходит',
    tone: 'bad',
    notes: ['Сумма велика для выручки', 'Нагрузка выше порога'],
  },
  variant: {
    tab: 'Проверенный вариант',
    amount: '2,9 млн ₽',
    term: '36 мес.',
    load: 34,
    verdict: 'Проходит все правила',
    tone: 'good',
    notes: ['Ставка 21% годовых', 'Нагрузка ниже порога'],
  },
} as const

const SCALE = 60
const THRESHOLD = 35

export function HeroPreview() {
  const [key, setKey] = useState<keyof typeof views>('requested')
  const v = views[key]
  return (
    <div className="hero-preview" role="group" aria-label="Пример карты решений">
      <div className="hero-preview__top">
        <span className="hero-preview__co">Пекарня Восход · кредит на оборудование</span>
        <span className="hero-preview__tag">Пример на синтетических данных</span>
      </div>
      <div className="hero-preview__tabs" role="tablist" aria-label="Условия">
        {(Object.keys(views) as (keyof typeof views)[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={key === k}
            className={`hero-preview__tab${key === k ? ' hero-preview__tab_on' : ''}`}
            onClick={() => setKey(k)}
          >
            {views[k].tab}
          </button>
        ))}
      </div>
      <div className="hero-preview__nums" aria-live="polite">
        <div><span>Сумма</span><b>{v.amount}</b></div>
        <div><span>Срок</span><b>{v.term}</b></div>
        <div><span>Долговая нагрузка</span><b>{v.load}%</b></div>
      </div>
      <div className="hero-preview__gauge">
        <div className="hero-preview__track" role="img" aria-label={`Нагрузка ${v.load}% при пороге ${THRESHOLD}%`}>
          <span className={`hero-preview__fill hero-preview__fill_${v.tone}`} style={{ width: `${(v.load / SCALE) * 100}%` }} />
          <span className="hero-preview__limit" style={{ left: `${(THRESHOLD / SCALE) * 100}%` }}><i>порог {THRESHOLD}%</i></span>
        </div>
      </div>
      <div className={`hero-preview__verdict hero-preview__verdict_${v.tone}`}>
        <b>{v.verdict}</b>
        <ul>
          {v.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      </div>
    </div>
  )
}
