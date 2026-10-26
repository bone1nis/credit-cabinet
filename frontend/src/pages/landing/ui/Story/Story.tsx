import { useEffect, useRef, useState } from 'react'
import { useMediaQuery, useReducedMotion } from '@/shared/lib'
import { clamp01, easeOut, lerp, subscribeFrame } from '../../model/frame-loop'
import { example, loadOf, mln, paymentOf, rub } from '../../model/example'
import './Story.scss'

const HEADER = 60
const PATH = 'M70,60 C300,30 540,90 500,200 C470,290 140,250 120,360 C100,470 470,440 490,550 C505,640 260,680 110,645'

const steps = [
  { title: 'Запрос', text: 'Пять шагов: параметры, компания, финансы, документы, проверка. Данные компании и обороты подставляются, черновик сохраняется.' },
  { title: 'Проверка', text: 'Правила банка проверяют компанию и запрос: сумму, срок, долговую нагрузку, возраст бизнеса.' },
  { title: 'Ограничение', text: 'Платёж высок для ваших поступлений: долговая нагрузка выше порога 35%. Это причина, а не «отказано».' },
  { title: 'Проверенные альтернативы', text: 'До двух вариантов суммы и срока, прошедших все правила продукта. Не «увеличьте срок» наугад, а условия, которые банк уже проверил.' },
  { title: 'Выбор', text: 'Клиент сравнивает варианты и выбирает. Платёж и нагрузка пересчитываются под выбранный вариант.' },
  { title: 'Итог', text: 'Ответ клиента и решение сотрудника остаются в той же заявке: не нужны звонки, повторные анкеты и поиск, что было согласовано.' },
]

/** Куда ставить подпись узла, чтобы она не лежала на линии: br — под узлом справа, bl — под слева, al — над слева, be — под, прижата к узлу справа, b — под узлом. */
const labelPos = ['br', 'bl', 'al', 'be', 'al', 'b'] as const

const requestPay = paymentOf(example.request)
const variantPay = paymentOf(example.variant)
const requestLoad = loadOf(example.request)
const variantLoad = loadOf(example.variant)
const amountText = (mlnValue: number) => mlnValue.toFixed(1).replace('.', ',')

/** Значения таблицы на этапе step с локальным прогрессом loc (0..1). */
function valuesAt(step: number, loc: number) {
  const k = easeOut(loc)
  const m = step > 4 ? 1 : step === 4 ? k : 0
  const requested = example.request / 1_000_000
  const variant = example.variant / 1_000_000
  return {
    amount: step === 0 ? requested * k : lerp(requested, variant, m),
    pay: step < 1 ? 0 : step === 1 ? requestPay * k : lerp(requestPay, variantPay, m),
    load: step < 2 ? 0 : step === 2 ? requestLoad * k : lerp(requestLoad, variantLoad, m),
  }
}

/**
 * Pinned story: секция 560vh, левый текст и числа меняются по этапам, на SVG-пути едет маркер (один общий rAF).
 * При prefers-reduced-motion и на узких экранах — статичный итог: все этапы списком и конечные значения.
 */
export function Story() {
  const reduced = useReducedMotion()
  const wide = useMediaQuery('(min-width: 900px)')
  const scene = wide && !reduced
  const [sceneStep, setStep] = useState(0)
  const [sceneCopyOn, setCopyOn] = useState(true)
  const step = scene ? sceneStep : 5
  const copyOn = scene ? sceneCopyOn : true
  const [nodes, setNodes] = useState<{ x: number; y: number }[]>([])
  const sectionRef = useRef<HTMLElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const progRef = useRef<SVGPathElement>(null)
  const markerRef = useRef<HTMLSpanElement>(null)
  const amountRef = useRef<HTMLSpanElement>(null)
  const payRef = useRef<HTMLSpanElement>(null)
  const loadRef = useRef<HTMLSpanElement>(null)
  const shown = useRef(-1)

  // Точки этапов на пути.
  useEffect(() => {
    const path = pathRef.current
    if (!path || typeof path.getTotalLength !== 'function') return
    const length = path.getTotalLength()
    setNodes(steps.map((_, i) => {
      const p = path.getPointAtLength((i / (steps.length - 1)) * length)
      return { x: p.x, y: p.y }
    }))
  }, [])

  useEffect(() => {
    if (!scene) return
    const section = sectionRef.current
    const path = pathRef.current
    if (!section || !path || typeof path.getTotalLength !== 'function') return
    const length = path.getTotalLength()
    let timer = 0
    let lastKey = ''
    shown.current = -1
    const unsubscribe = subscribeFrame(() => {
      const vh = window.innerHeight
      const rect = section.getBoundingClientRect()
      const range = Math.max(1, rect.height - (vh - HEADER))
      // Последний этап достигается на 88% прокрутки, чтобы итог успевал показаться до конца закреплённой секции.
      const p = clamp01((HEADER - rect.top) / (range * 0.88))
      const key = p.toFixed(4)
      if (key === lastKey) return
      lastKey = key
      const f = p * 6
      const current = Math.min(5, Math.floor(f))
      const loc = clamp01(f - current)
      if (current !== shown.current) {
        shown.current = current
        window.clearTimeout(timer)
        setCopyOn(false)
        timer = window.setTimeout(() => { setStep(current); setCopyOn(true) }, 130)
      }
      const frac = clamp01((f - 0.5) / 5)
      const pt = path.getPointAtLength(frac * length)
      const marker = markerRef.current
      if (marker) { marker.style.left = `${(pt.x / 6).toFixed(2)}%`; marker.style.top = `${(pt.y / 7).toFixed(2)}%` }
      if (progRef.current) progRef.current.style.strokeDashoffset = String(1 - frac)
      const v = valuesAt(current, loc)
      if (amountRef.current) amountRef.current.textContent = amountText(v.amount)
      if (payRef.current) payRef.current.textContent = rub(v.pay)
      if (loadRef.current) loadRef.current.textContent = String(Math.round(v.load))
    })
    return () => {
      unsubscribe()
      window.clearTimeout(timer)
    }
  }, [scene])

  const final = valuesAt(5, 1)
  const failing = step === 2 || step === 3
  const cur = steps[step]
  const rowOn = (from: number) => (step >= from ? '' : ' story__row_off')
  const nodeAt = (i: number) => nodes[i]

  return (
    <section ref={sectionRef} className={`story${scene ? ' story_scene' : ''}`} aria-labelledby="story-title">
      <div className="story__pin">
        <div className="story__left">
          <div className="story__eyebrow">КАК РАБОТАЕТ АЛЬФА.НАВИГАТОР{scene ? ` · 0${step + 1} / 06` : ''}</div>
          <h2 id="story-title" className="story__heading">{scene ? cur.title : 'От запроса до решения в одной заявке'}</h2>
          {scene ? (
            <p className="story__text" style={{ opacity: copyOn ? 1 : 0 }}>{cur.text}</p>
          ) : (
            <ol className="story__list">
              {steps.map((s, i) => (
                <li key={s.title}><span aria-hidden>0{i + 1}</span><div><b>{s.title}</b><p>{s.text}</p></div></li>
              ))}
            </ol>
          )}
          <dl className="story__table">
            <div className={`story__row${rowOn(0)}`}><dt>Запрошено</dt><dd className={failing ? 'story__bad' : undefined}><span ref={amountRef}>{scene ? '0,0' : amountText(final.amount)}</span> млн ₽</dd></div>
            <div className={`story__row${rowOn(0)}`}><dt>Срок</dt><dd>{example.term} мес.</dd></div>
            <div className={`story__row${rowOn(1)}`}><dt>Платёж в месяц · ставка {Math.round(example.rate * 100)}%</dt><dd>≈ <span ref={payRef}>{scene ? '0' : rub(final.pay)}</span> ₽</dd></div>
            <div className={`story__row${rowOn(2)}`}><dt>Долговая нагрузка · порог {Math.round(example.threshold * 100)}%</dt><dd className={failing ? 'story__bad' : undefined}><span ref={loadRef}>{scene ? '0' : Math.round(final.load)}</span>%</dd></div>
            <div className={`story__row${rowOn(3)}`}><dt>Проверенный вариант</dt><dd>{mln(example.variant)} млн ₽ / {example.term} мес.</dd></div>
            <div className={`story__row${rowOn(4)}`}><dt>Ответ клиента</dt><dd className="story__small">в той же заявке, сотрудник видит</dd></div>
          </dl>
          <p className="story__note">Пример на данных «{example.company}»: значения демонстрационные.</p>
        </div>
        <div className="story__art" aria-hidden>
          <svg viewBox="0 0 600 700">
            <path ref={pathRef} d={PATH} fill="none" stroke="#D6D2C9" strokeWidth="2" strokeDasharray="6 8" />
            <path ref={progRef} d={PATH} fill="none" stroke="#16171B" strokeWidth="3" pathLength="1" strokeDasharray="1" strokeDashoffset={scene ? 1 : 0} />
          </svg>
          {nodes.length > 0 && step >= 2 && (
            <div className="story__thr" style={{ left: `${(nodeAt(2).x / 6)}%`, top: `${(nodeAt(2).y / 7)}%` }}><span>порог {Math.round(example.threshold * 100)}%</span></div>
          )}
          {nodes.map((n, i) => (
            <div key={steps[i].title} className="story__node" style={{ left: `${n.x / 6}%`, top: `${n.y / 7}%` }} data-on={step >= i ? '' : undefined} data-pos={labelPos[i]}>
              <i /><span>0{i + 1} {steps[i].title}</span>
            </div>
          ))}
          {nodes.length > 0 && step >= 3 && (
            <div className="story__alt" style={{ left: `${nodeAt(3).x / 6}%`, top: `${nodeAt(3).y / 7}%` }}>
              <i /><span>{mln(example.variant)} млн · {example.term} мес.</span>
            </div>
          )}
          {scene && <span ref={markerRef} className="story__marker" />}
        </div>
      </div>
    </section>
  )
}
