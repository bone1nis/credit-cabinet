import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMediaQuery, useReducedMotion } from '@/shared/lib'
import { easeInOut, easeOut, clamp01, lerp, subscribeFrame } from '../../model/frame-loop'
import { example, loadOf, maxAmountFor, mln, paymentOf, rub } from '../../model/example'
import { useCountUp } from '../../model/use-count-up'
import './HeroStage.scss'

/**
 * Hero: «экран» с картой решений на данных примера (Пекарня Восход: запрос 4,5 млн ₽ не проходит по нагрузке, проверенный вариант — 2,9 млн ₽).
 * На широких экранах экран лежит в перспективе и поднимается к зрителю по мере прокрутки (sticky 240vh, один общий rAF).
 * При prefers-reduced-motion и на узких экранах сцена статична: экран показан сразу, этапы можно переключать вручную.
 */
const phases = [
  { id: 'apply', title: 'Заявка' },
  { id: 'check', title: 'Проверка' },
  { id: 'map', title: 'Карта решений' },
  { id: 'pick', title: 'Ваш выбор' },
  { id: 'decision', title: 'Решение' },
] as const

const verdicts = [
  { tone: 'idle', tag: 'ЗАЯВКА', head: 'Заполняем заявку', note: 'Данные компании и обороты подставляются сами' },
  { tone: 'idle', tag: 'ПРОВЕРКА', head: 'Проверяем по правилам банка', note: 'Полнота, компания, кредитная история, оценка риска' },
  { tone: 'bad', tag: 'НЕ ПРОХОДИТ', head: 'Запрос не проходит', note: 'Нагрузка выше порога — банк уже считает варианты' },
  { tone: 'pick', tag: 'ВАРИАНТЫ', head: 'Выберите проверенный вариант', note: 'Он прошёл все правила продукта' },
  { tone: 'good', tag: 'ПРОХОДИТ', head: 'Вариант проходит все правила', note: 'Сотрудник подготовит предложение в этой же заявке' },
] as const

const STEP_MS = 2400
const HEADER = 60
/** Доля прокрутки секции, за которую экран поднимается; дальше листаются этапы примера. */
const INTRO_SHARE = 0.4
const NAV_VIEW = { x: 1000, y: 600 }
const TERM_MIN = 6
const TERM_MAX = 60
const AMOUNT_MAX = 6_000_000
const xOf = (term: number) => ((term - TERM_MIN) / (TERM_MAX - TERM_MIN)) * 100
const yOf = (amount: number) => (1 - amount / AMOUNT_MAX) * 100

/** Граница «проходит / не проходит» по сумме и сроку и область за ней — из той же формулы платежа и порога нагрузки. */
function useBoundary() {
  return useMemo(() => {
    const pts: [number, number][] = []
    for (let n = TERM_MIN; n <= TERM_MAX; n += 2) {
      const amount = Math.min(AMOUNT_MAX, maxAmountFor(n))
      pts.push([(xOf(n) / 100) * NAV_VIEW.x, (yOf(amount) / 100) * NAV_VIEW.y])
    }
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
    const out = `${line} L${NAV_VIEW.x},0 L0,0 Z`
    const mid = pts[Math.round(pts.length * 0.84)]
    return { line, out, label: { left: `${(mid[0] / NAV_VIEW.x) * 100}%`, top: `${(mid[1] / NAV_VIEW.y) * 100}%` } }
  }, [])
}

export function HeroStage({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion()
  const wide = useMediaQuery('(min-width: 900px)')
  const scene = wide && !reduced
  const [phase, setIndex] = useState(reduced ? 4 : 0)
  const index = reduced ? 4 : phase
  const [manual, setManual] = useState(false)
  const boundary = useBoundary()

  const sectionRef = useRef<HTMLElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const sideRef = useRef<HTMLDivElement>(null)
  const skipRef = useRef<HTMLButtonElement>(null)
  const skipped = useRef(false)
  const shownPhase = useRef(0)

  useEffect(() => {
    // В сцене этапы листаются прокруткой (ниже), по таймеру — только на узких экранах.
    if (reduced || manual || scene) return
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % phases.length), STEP_MS)
    return () => window.clearTimeout(timer)
  }, [phase, reduced, manual, scene])

  // Сцена: один rAF-подписчик; отписывается при размонтировании или выходе из режима сцены.
  useEffect(() => {
    const section = sectionRef.current
    const text = textRef.current
    const stage = stageRef.current
    const layers = sideRef.current ? Array.from(sideRef.current.children) as HTMLElement[] : []
    const skip = skipRef.current
    if (!scene || !section || !text || !stage) return
    const t0 = performance.now()
    let lastKey = ''
    const unsubscribe = subscribeFrame((now) => {
      const vh = window.innerHeight
      const intro = skipped.current ? 1 : easeInOut(clamp01((now - t0) / 2600))
      const rect = section.getBoundingClientRect()
      const range = Math.max(1, rect.height - (vh - HEADER))
      const raw = clamp01((HEADER - rect.top) / range)
      // Первые 40% прокрутки экран поднимается, остальное — пять этапов примера, по одному на долю прокрутки.
      const q = clamp01(raw / INTRO_SHARE)
      const phaseNow = Math.min(phases.length - 1, Math.floor(clamp01((raw - INTRO_SHARE) / (1 - INTRO_SHARE)) * phases.length))
      if (phaseNow !== shownPhase.current) { shownPhase.current = phaseNow; setIndex(phaseNow) }
      const c = Math.min(1, 0.6 * intro + 0.4 * q)
      const top = text.offsetHeight + 28
      const key = `${c.toFixed(4)}|${top}|${phaseNow}`
      if (key === lastKey) return
      lastKey = key
      stage.style.top = `${top}px`
      const finalY = 20 - top
      let z: number, y: number, rx: number, ry: number
      if (c <= 0.6) {
        const k = easeOut(c / 0.6)
        z = lerp(-1600, -200, k); y = lerp(260, 30, k); rx = lerp(64, 20, k); ry = lerp(-9, 0, k)
      } else {
        const k = easeInOut((c - 0.6) / 0.4)
        z = lerp(-200, 0, k); y = lerp(30, finalY, k); rx = lerp(20, 0, k); ry = 0
      }
      stage.style.transform = `translate3d(0,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`
      // «Разнесённые слои»: боковые панели отходят к зрителю, пока экран лежит, и садятся на место, когда он поднялся.
      const d = c < 0.6 ? easeOut(c / 0.6) : 1 - easeInOut(clamp01((c - 0.6) / 0.36))
      layers.forEach((layer, i) => {
        layer.style.transform = `translate3d(${(d * (14 + i * 8)).toFixed(1)}px,0,${(d * (70 + i * 55)).toFixed(1)}px)`
        layer.style.boxShadow = d > 0.04 ? `0 ${(24 * d).toFixed(0)}px ${(48 * d).toFixed(0)}px -18px rgba(22,23,27,${(0.4 * d).toFixed(2)})` : 'none'
      })
      const fade = clamp01((c - 0.64) / 0.2)
      text.style.opacity = String(1 - fade)
      text.style.transform = `translateY(${(-fade * 90).toFixed(1)}px)`
      text.style.pointerEvents = fade > 0.5 ? 'none' : 'auto'
      // Скрытый текст не должен получать фокус клавиатуры.
      text.style.visibility = fade >= 0.98 ? 'hidden' : 'visible'
      if (skip) {
        skip.style.opacity = String(1 - clamp01((c - 0.85) / 0.1))
        skip.style.visibility = c > 0.95 ? 'hidden' : 'visible'
      }
    })
    return () => {
      unsubscribe()
      for (const el of [stage, text, skip]) el?.removeAttribute('style')
      for (const layer of layers) {
        layer.style.transform = ''
        layer.style.boxShadow = ''
      }
    }
  }, [scene])

  const skipIntro = () => {
    skipped.current = true
    const section = sectionRef.current
    if (!section) return
    const rect = section.getBoundingClientRect()
    const range = rect.height - (window.innerHeight - HEADER)
    window.scrollTo({ top: window.scrollY + rect.top - HEADER + range * INTRO_SHARE, behavior: 'smooth' })
  }

  const amount = useCountUp(index >= 1 ? example.request / 1_000_000 : 0, reduced)
  const load = useCountUp(index >= 2 ? loadOf(example.request) : 0, reduced)
  const variantLoad = useCountUp(index >= 3 ? loadOf(example.variant) : 0, reduced)
  const verdict = verdicts[index]
  const failing = index >= 2
  const requestLabel = `${mln(example.request)} млн ₽ · ${example.term} мес.`

  return (
    <section ref={sectionRef} className={`hero${scene ? ' hero_scene' : ''}`} aria-label="О продукте">
      <div className="hero__pin">
        <div ref={textRef} className="hero__text">{children}</div>
        <div className="hero__persp">
          <div ref={stageRef} className="hero__stage">
            <div className="hero__screen" role="group" aria-label="Пример карты решений">
              <div className="hero__bar" aria-hidden>
                <span className="hero__logo">А</span>
                <span>Карта решений</span>
                <span className="hero__barRight">{example.company} · {example.product} · ставка {Math.round(example.rate * 100)}%</span>
              </div>
              <div className="hero__body">
                <div className="hero__plane" aria-hidden>
                  <svg viewBox={`0 0 ${NAV_VIEW.x} ${NAV_VIEW.y}`} preserveAspectRatio="none">
                    <defs>
                      <pattern id="hero-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="9" stroke="#DDD8CD" strokeWidth="2" /></pattern>
                    </defs>
                    <path d={boundary.out} fill="url(#hero-hatch)" />
                    <g stroke="#E6E2D9" strokeWidth="1">
                      {[1, 2, 3, 4, 5].map((n) => <line key={`y${n}`} x1="0" y1={n * 100} x2="1000" y2={n * 100} vectorEffect="non-scaling-stroke" />)}
                      {[12, 24, 36, 48].map((n) => <line key={`x${n}`} x1={xOf(n) * 10} y1="0" x2={xOf(n) * 10} y2="600" vectorEffect="non-scaling-stroke" />)}
                    </g>
                    <path d={boundary.line} fill="none" stroke="#16171B" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                    <line className="hero__link" style={{ opacity: index >= 3 ? 1 : 0 }} x1={xOf(example.term) * 10} y1={yOf(example.request) * 6} x2={xOf(example.term) * 10} y2={yOf(example.variant) * 6} stroke="#EF3124" strokeWidth="1.5" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
                  </svg>
                  <span className="hero__zone hero__zone_out">ЗА ПРЕДЕЛАМИ ПРАВИЛ</span>
                  <span className="hero__zone hero__zone_in">ПРОХОДИТ ПО ПРАВИЛАМ</span>
                  <span className="hero__curveLabel" style={boundary.label}>граница нагрузки {Math.round(example.threshold * 100)}%</span>
                  {[12, 24, 36, 48].map((n) => <span key={n} className="hero__tick hero__tick_x" style={{ left: `${xOf(n)}%` }}>{n}</span>)}
                  {[2, 4, 6].map((n) => <span key={n} className="hero__tick hero__tick_y" style={n === 6 ? { top: '6px', transform: 'none' } : { top: `${yOf(n * 1_000_000)}%` }}>{n} млн</span>)}
                  <span className={`hero__dot${failing ? ' hero__dot_bad' : ''}${index >= 1 ? '' : ' hero__off'}`} style={{ left: `${xOf(example.term)}%`, top: `${yOf(example.request)}%` }}>
                    <i /><b>{requestLabel}</b>
                  </span>
                  <span className={`hero__dot hero__dot_alt${index >= 4 ? ' hero__dot_ok' : ''}${index >= 3 ? '' : ' hero__off'}`} style={{ left: `${xOf(example.term)}%`, top: `${yOf(example.variant)}%` }}>
                    <i /><b>{mln(example.variant)} млн ₽ · {example.term} мес.</b>
                  </span>
                </div>

                <div ref={sideRef} className="hero__side">
                  <div className="hero__layer hero__layer_pills">
                    <ol className="hero__pills" aria-label="Этапы примера">
                      {phases.map((p, i) => (
                        <li key={p.id}>
                          <button type="button" className={`hero__pill${i === index ? ' hero__pill_on' : ''}${i < index ? ' hero__pill_past' : ''}`}
                            aria-pressed={i === index} onClick={() => { setManual(true); setIndex(i) }}>
                            <span aria-hidden>{i < index ? '✓' : i + 1}</span>{p.title}
                          </button>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div className={`hero__layer hero__verdict hero__verdict_${verdict.tone}`} role="status" aria-live={manual ? 'polite' : 'off'}>
                    <span className="hero__tag" aria-hidden>{verdict.tag}</span>
                    <b>{verdict.head}</b>
                    <small>{verdict.note}</small>
                  </div>
                  <dl className="hero__layer hero__rows">
                    <div><dt>Запрос</dt><dd>{index >= 1 ? `${amount.toFixed(1).replace('.', ',')} млн ₽ · ${example.term} мес.` : '—'}</dd></div>
                    <div><dt>Долговая нагрузка · порог {Math.round(example.threshold * 100)}%</dt><dd className={failing ? 'hero__bad' : undefined}>{index >= 2 ? `${Math.round(load)}%` : '—'}</dd></div>
                    <div><dt>Платёж в месяц</dt><dd>{index >= 1 ? `≈ ${rub(paymentOf(example.request))} ₽` : '—'}</dd></div>
                  </dl>
                  <div className={`hero__layer hero__variants${index >= 3 ? '' : ' hero__off'}`}>
                    <span className="hero__tag" aria-hidden>ПРОВЕРЕННЫЕ ВАРИАНТЫ</span>
                    <div className={`hero__variant${index >= 4 ? ' hero__variant_chosen' : ''}`}>
                      <span className="hero__radio" aria-hidden />
                      <span className="hero__variantText">
                        <b>Меньшая сумма: {mln(example.variant)} млн ₽ на {example.term} мес.</b>
                        <small>ставка {Math.round(example.rate * 100)}% · нагрузка {Math.round(index >= 3 ? variantLoad : loadOf(example.variant))}% — ниже порога</small>
                      </span>
                      <span className="hero__pay"><b>≈ {rub(paymentOf(example.variant))} ₽</b><small>в месяц</small></span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {scene && <button ref={skipRef} type="button" className="hero__skip" onClick={skipIntro}>Пропустить анимацию ↓</button>}
      </div>
    </section>
  )
}
