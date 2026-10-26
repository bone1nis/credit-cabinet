import { useState } from 'react'
import { processLanes, processStages } from '@/entities/demo'
import './CreditPath.scss'

/** Семь этапов реального процесса заявки на трёх дорожках: клиент, правила банка, сотрудник. Этап выбирается нажатием. */
export function CreditPath({ onCheck }: { onCheck: (scenarioLetter: string) => void }) {
  const [active, setActive] = useState(0)
  const stage = processStages[active]
  return (
    <div className="credit-path">
      <div className="credit-path__scroll">
        <div className="credit-path__grid">
          <ol className="credit-path__stages">
            <li aria-hidden />
            {processStages.map((s, i) => (
              <li key={s.name}>
                <button type="button" className={`credit-path__stage${i === active ? ' credit-path__stage_on' : ''}${i > active ? ' credit-path__stage_next' : ''}`} aria-pressed={i === active} onClick={() => setActive(i)}>
                  <span className="credit-path__n" aria-hidden>0{i + 1}</span>
                  <span className="credit-path__name">{s.name}</span>
                  <span className="credit-path__lane-tag" aria-hidden>{processLanes[s.lane]}</span>
                </button>
              </li>
            ))}
          </ol>
          {processLanes.map((lane, l) => (
            <div key={lane} className="credit-path__lane" aria-hidden>
              <span className="credit-path__laneName">{lane}</span>
              {processStages.map((s, i) => (
                <div key={s.name} className="credit-path__cell">
                  <i className={i < active ? 'is-past' : i === active ? 'is-now' : undefined} style={{ width: s.lane !== l ? '0' : i === active ? '100%' : '28px' }} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="credit-path__detail" key={stage.name}>
        <div className="credit-path__who">
          <span className="credit-path__label">Этап 0{active + 1} · {processLanes[stage.lane]}</span>
          <h3>{stage.name}</h3>
        </div>
        <p className="credit-path__desc">{stage.desc}</p>
        <div className="credit-path__see">
          <div><span className="credit-path__label credit-path__label_muted">Что видно</span><b>{stage.see}</b></div>
          <button type="button" className="credit-path__check" onClick={() => onCheck(stage.scenario)}>Где проверить: сценарий {stage.scenario} →</button>
        </div>
      </div>
    </div>
  )
}
