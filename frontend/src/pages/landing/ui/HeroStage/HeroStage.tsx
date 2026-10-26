import { useEffect, useState } from 'react'
import { useMediaQuery } from '@/shared/lib'
import { useCountUp } from '../../model/use-count-up'
import './HeroStage.scss'

/**
 * Миниатюра настоящей «Карты решений» (как на странице заявки) на данных демо-заявки «Пекарня Восход»:
 * запрос 4,5 млн ₽ / 36 мес. не проходит по нагрузке (48% при пороге 35%), проверенный вариант — 2,9 млн ₽,
 * платёж ≈ 109 258 ₽ в месяц, ставка 21%, нагрузка 34%. Значения демонстрационные.
 * Этапы сменяются сами, пока пользователь не взял управление; при отключённом движении видна итоговая карта.
 */
const phases = [
  { id: 'apply', title: 'Заявка' },
  { id: 'check', title: 'Проверка' },
  { id: 'map', title: 'Карта решений' },
  { id: 'pick', title: 'Ваш выбор' },
  { id: 'decision', title: 'Решение' },
] as const

const STEP_MS = 2400
const THRESHOLD = 35
const SCALE = 60
const fmt = (n: number) => n.toFixed(1).replace('.', ',')

const verdicts = [
  { tone: 'idle', head: 'Заполняем заявку', note: 'Данные компании и обороты подставляются сами' },
  { tone: 'idle', head: 'Проверяем по правилам банка', note: 'Полнота, компания, кредитная история, оценка риска' },
  { tone: 'bad', head: 'Запрос не проходит', note: 'Нагрузка выше порога — банк уже считает варианты' },
  { tone: 'pick', head: 'Выберите проверенный вариант', note: 'Он прошёл все правила продукта' },
  { tone: 'good', head: 'Вариант проходит все правила', note: 'Сотрудник подготовит предложение в этой же заявке' },
] as const

export function HeroStage() {
  const still = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [index, setIndex] = useState(still ? 4 : 0)
  const [manual, setManual] = useState(false)

  useEffect(() => {
    if (still || manual) return
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % phases.length), STEP_MS)
    return () => window.clearTimeout(timer)
  }, [index, still, manual])

  const amount = useCountUp(index >= 1 ? 4.5 : 0, still)
  const load = useCountUp(index >= 2 ? 48 : 0, still)
  const variantLoad = useCountUp(index >= 3 ? 34 : 0, still)
  const verdict = verdicts[index]

  return (
    <div className="hero-stage">
      <ol className="hero-stage__pills" aria-label="Этапы примера">
        {phases.map((p, i) => (
          <li key={p.id}>
            <button type="button" className={`hero-stage__pill${i === index ? ' hero-stage__pill_on' : ''}${i < index ? ' hero-stage__pill_past' : ''}`}
              aria-pressed={i === index} onClick={() => { setManual(true); setIndex(i) }}>
              <span aria-hidden>{i < index ? '✓' : i + 1}</span>{p.title}
            </button>
          </li>
        ))}
      </ol>

      <div className="hero-stage__map" role="group" aria-label="Пример карты решений">
        <div className="hero-stage__mapHead">
          <b>Карта решений</b>
          <span>Пекарня Восход · кредит на оборудование</span>
        </div>

        <ol className="hero-stage__rail">
          <li className={`hero-stage__node${index >= 1 ? ' hero-stage__node_on' : ''}${index >= 2 ? ' hero-stage__node_link' : ''}`}>
            <span className="hero-stage__cap">Ваш запрос</span>
            <div className="hero-stage__amount" aria-live="off">
              <b>{fmt(amount)} млн ₽</b><span>на 36 мес.</span>
            </div>
            <span className={`hero-stage__flag${index >= 2 ? ' hero-stage__flag_bad' : ''}`}>
              {index >= 2 ? 'Запрос не проходит проверки' : 'Проверяем запрос'}
            </span>
          </li>

          <li className={`hero-stage__node${index >= 2 ? ' hero-stage__node_on' : ''}${index >= 3 ? ' hero-stage__node_link' : ''}`}>
            <span className="hero-stage__cap">Что не проходит</span>
            <b className="hero-stage__issue">Платёж высок для ваших поступлений</b>
            <div className="hero-stage__gaugeHead"><span>Долговая нагрузка</span><b>{Math.round(load)}%</b></div>
            <div className="hero-stage__track" role="img" aria-label={`Нагрузка 48% при пороге ${THRESHOLD}%`}>
              <span className="hero-stage__fill hero-stage__fill_bad" style={{ width: `${(load / SCALE) * 100}%` }} />
              <span className="hero-stage__limit" style={{ left: `${(THRESHOLD / SCALE) * 100}%` }}><i>порог {THRESHOLD}%</i></span>
            </div>
          </li>

          <li className={`hero-stage__node${index >= 3 ? ' hero-stage__node_on' : ''}`}>
            <span className="hero-stage__cap">Проверенные варианты</span>
            <div className={`hero-stage__variant${index >= 4 ? ' hero-stage__variant_chosen' : ''}`}>
              <span className="hero-stage__radio" aria-hidden />
              <span className="hero-stage__variantText">
                <b>Меньшая сумма: 2,9 млн ₽ на 36 мес.</b>
                <small>ставка 21% · нагрузка {Math.round(variantLoad)}% — ниже порога</small>
              </span>
              <span className="hero-stage__pay"><b>≈ 109 258 ₽</b><small>в месяц</small></span>
            </div>
          </li>
        </ol>

        <div className={`hero-stage__verdict hero-stage__verdict_${verdict.tone}`} role="status">
          <span className="hero-stage__icon" aria-hidden>{verdict.tone === 'good' ? '✓' : verdict.tone === 'bad' ? '!' : verdict.tone === 'pick' ? '→' : '…'}</span>
          <span><b>{verdict.head}</b><small>{verdict.note}</small></span>
        </div>
      </div>
    </div>
  )
}
