import { useEffect, useState } from 'react'
import { gaugeArc, gaugePoint, needleRotation, percent, type Tone } from '@/shared/lib'
import './RiskGauge.scss'

const CX = 100
const CY = 96
const R = 78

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
  // Стрелка выходит из нуля к значению один раз при показе; при prefers-reduced-motion переход отключён в стилях.
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(score))
    return () => cancelAnimationFrame(frame)
  }, [score])
  const tick = (value: number) => {
    const p = gaugePoint(value, CX, CY, R + 16)
    return <text x={p.x} y={p.y} className="risk-gauge__tick">{value}</text>
  }

  return (
    <figure className={`risk-gauge risk-gauge_${tone}`} aria-label={`Оценка риска: ${label.toLowerCase()}, ${score} из 100`}>
      <svg viewBox="0 0 200 112" className="risk-gauge__svg" aria-hidden="true" focusable="false">
        {/* Крайние зоны со скруглёнными концами, средняя сверху перекрывает их внутренние скругления. */}
        <path d={gaugeArc(0, zones.mediumRiskMin, CX, CY, R)} className="risk-gauge__zone risk-gauge__zone_negative" />
        <path d={gaugeArc(zones.lowRiskMin, 100, CX, CY, R)} className="risk-gauge__zone risk-gauge__zone_positive" />
        <path d={gaugeArc(zones.mediumRiskMin, zones.lowRiskMin, CX, CY, R)} className="risk-gauge__zone risk-gauge__zone_attention risk-gauge__zone_inner" />
        {tick(zones.mediumRiskMin)}
        {tick(zones.lowRiskMin)}
        <g className="risk-gauge__needle" style={{ transform: `rotate(${needleRotation(shown)}deg)` }}>
          <path d={`M ${CX - 4} ${CY} L ${CX} ${CY - R + 14} L ${CX + 4} ${CY} Z`} />
        </g>
        <circle cx={CX} cy={CY} r={7} className="risk-gauge__hub" />
      </svg>
      <figcaption className="risk-gauge__caption">
        <span className="risk-gauge__label">{label}</span>
        <span className="risk-gauge__score"><b>{score}</b> из 100</span>
        {variant === 'client' && reason && <span className="risk-gauge__note">{reason}</span>}
        {variant === 'staff' && probabilityOfDefault != null && (
          <span className="risk-gauge__note">Условная вероятность дефолта {percent(probabilityOfDefault)}</span>
        )}
      </figcaption>
    </figure>
  )
}
