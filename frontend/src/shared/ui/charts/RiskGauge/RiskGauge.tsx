import { useEffect, useState } from 'react'
import { gaugeArc, gaugePoint, needleRotation, percent, type Tone } from '@/shared/lib'
import { useChartReveal, useCountTo } from '../model'
import './RiskGauge.scss'

const CX = 100
const CY = 96
const R = 78
// Задержки дуг: красная, янтарная, зелёная (v6).
const ARC_DELAY = [0, 0.45, 0.8]

export interface RiskGaugeProps {
  /** Оценка 0–100. */
  score: number
  /** Границы зон: от lowRiskMin — низкий риск, от mediumRiskMin — средний, ниже — высокий. */
  zones: { lowRiskMin: number; mediumRiskMin: number }
  /** Категория от сервера (riskLevel): тон и подпись не пересчитываются по зонам. */
  tone: Tone
  label: string
  /** client — категория и короткое «почему»; staff — ещё вероятность дефолта. Версию модели не выводим (frontend/AGENTS.md). */
  variant: 'client' | 'staff'
  reason?: string
  probabilityOfDefault?: number
}

/** Полукруглая шкала оценки риска: три зоны, стрелка и подпись категории текстом. */
export function RiskGauge({ score, zones, tone, label, variant, reason, probabilityOfDefault }: RiskGaugeProps) {
  // Запуск по появлению в области видимости (тайминги v6, макет 1477): дуги по очереди по 0.55s с задержками 0 / 0.45 / 0.8s,
  // стрелка с перелётом 1.1s после паузы 0.6s, число считается за 1s после той же паузы.
  // При prefers-reduced-motion сразу итог. Повторный показ быстрый (speed < 1).
  const { ref, shown, speed } = useChartReveal<HTMLElement>('risk-gauge')
  const [needle, setNeedle] = useState(0)
  useEffect(() => {
    if (!shown || speed === 0) return
    const frame = requestAnimationFrame(() => setNeedle(score))
    return () => cancelAnimationFrame(frame)
  }, [score, shown, speed])
  const count = useCountTo(score, shown, 1000 * speed, 600 * speed)
  const arc = (i: number) => ({
    pathLength: 1, strokeDasharray: '1 1', strokeDashoffset: shown ? 0 : 1,
    style: { transitionDuration: `${0.55 * speed}s`, transitionDelay: `${ARC_DELAY[i] * speed}s` },
  })
  const tick = (value: number) => {
    const p = gaugePoint(value, CX, CY, R + 16)
    return <text x={p.x} y={p.y} className="risk-gauge__tick">{value}</text>
  }

  return (
    <figure ref={ref} className={`risk-gauge risk-gauge_${tone}`} aria-label={`Оценка риска: ${label.toLowerCase()}, ${score} из 100`}>
      <svg viewBox="0 0 200 112" className="risk-gauge__svg" aria-hidden="true" focusable="false">
        {/* Дуги рисуются по очереди: stroke-dashoffset по pathLength=1, концы прямые. */}
        <path d={gaugeArc(0, zones.mediumRiskMin, CX, CY, R)} className="risk-gauge__zone risk-gauge__zone_negative" {...arc(0)} />
        <path d={gaugeArc(zones.lowRiskMin, 100, CX, CY, R)} className="risk-gauge__zone risk-gauge__zone_positive" {...arc(2)} />
        <path d={gaugeArc(zones.mediumRiskMin, zones.lowRiskMin, CX, CY, R)} className="risk-gauge__zone risk-gauge__zone_attention risk-gauge__zone_inner" {...arc(1)} />
        {tick(zones.mediumRiskMin)}
        {tick(zones.lowRiskMin)}
        <g className="risk-gauge__needle" style={{ transform: `rotate(${needleRotation(speed === 0 ? score : needle)}deg)`, transitionDuration: `${1.1 * speed}s`, transitionDelay: `${0.6 * speed}s` }}>
          <path d={`M ${CX - 4} ${CY} L ${CX} ${CY - R + 14} L ${CX + 4} ${CY} Z`} />
        </g>
        <circle cx={CX} cy={CY} r={7} className="risk-gauge__hub" />
      </svg>
      <figcaption className="risk-gauge__caption">
        <span className="risk-gauge__label">{label}</span>
        <span className="risk-gauge__score"><b>{count}</b> из 100</span>
        {variant === 'client' && reason && <span className="risk-gauge__note">{reason}</span>}
        {variant === 'staff' && probabilityOfDefault != null && (
          <span className="risk-gauge__note">Условная вероятность дефолта {percent(probabilityOfDefault)}</span>
        )}
      </figcaption>
    </figure>
  )
}
