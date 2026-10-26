import { processLanes, processStages } from '@/entities/demo'
import { scenarioRoute, type Scenario } from '@/features/demo-scenarios'
import './ProcessRoutes.scss'

const VIEW = { w: 700, h: 288 }
const LANE_Y = [48, 144, 240]

/** Точки маршрута в координатах схемы: этап по горизонтали, дорожка по вертикали; маршруты разнесены на 6 px, чтобы не сливаться. */
function routePoints(scenario: Scenario, index: number, count: number) {
  const shift = (index - (count - 1) / 2) * 6
  return scenarioRoute(scenario).map((stage) => [50 + stage * 100, LANE_Y[processStages[stage].lane] + shift] as const)
}
const asAttr = (pts: readonly (readonly [number, number])[]) => pts.map((p) => p.join(',')).join(' ')

interface Props {
  scenarios: Scenario[]
  /** Сценарий, маршрут которого выделен (наведение или выбор). */
  focusId: string | null
  /** Сценарий, маршрут которого дорисовывается перед запуском. */
  launchingId: string | null
  isVisible: (s: Scenario) => boolean
}

/**
 * Схема процесса: три дорожки (клиент, правила банка, сотрудник) × семь этапов, поверх — маршруты сценариев.
 * Маршруты строятся из шагов сценариев приложения. Схема — иллюстрация к списку, поэтому скрыта от скринридеров:
 * тот же маршрут текстом есть в карточке выбранного сценария.
 */
export function ProcessRoutes({ scenarios, focusId, launchingId, isVisible }: Props) {
  const focusIndex = scenarios.findIndex((s) => s.id === focusId)
  const focus = focusIndex >= 0 ? scenarios[focusIndex] : null
  const focusPts = focus ? routePoints(focus, focusIndex, scenarios.length) : []
  const last = focusPts[focusPts.length - 1]
  const launchIndex = scenarios.findIndex((s) => s.id === (launchingId ?? focusId))
  const launchPts = launchIndex >= 0 ? routePoints(scenarios[launchIndex], launchIndex, scenarios.length) : []
  const pos = (p: readonly [number, number]) => ({ left: `${(p[0] / VIEW.w) * 100}%`, top: `${(p[1] / VIEW.h) * 100}%` })

  return (
    <div className="process-routes" aria-hidden>
      <div className="process-routes__grid">
        <div className="process-routes__lanes">
          <span />
          {processLanes.map((lane) => <span key={lane}>{lane}</span>)}
        </div>
        <div className="process-routes__body">
          <ol className="process-routes__stages">
            {processStages.map((s, i) => (
              <li key={s.name}><span>0{i + 1}</span><b>{s.name}</b></li>
            ))}
          </ol>
          <div className="process-routes__plot">
            <svg viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="none">
              {scenarios.map((s, i) => {
                const on = s.id === focusId
                return (
                  <polyline key={s.id} className={`process-routes__route${on ? ' process-routes__route_on' : ''}${isVisible(s) ? '' : ' process-routes__route_off'}`}
                    points={asAttr(routePoints(s, i, scenarios.length))} vectorEffect="non-scaling-stroke" />
                )
              })}
              {launchPts.length > 1 && (
                <>
                  {/* Дорисовка — раскрытие слева направо маской: dasharray вместе с non-scaling-stroke считается в экранных пикселях и рисует «жирный» хвост. */}
                  <clipPath id="process-routes-reveal"><rect className={`process-routes__reveal${launchingId ? ' process-routes__reveal_on' : ''}`} x="0" y="0" width={VIEW.w} height={VIEW.h} /></clipPath>
                  <polyline className="process-routes__draw" clipPath="url(#process-routes-reveal)" points={asAttr(launchPts)} vectorEffect="non-scaling-stroke" />
                </>
              )}
            </svg>
            {focusPts.map((p) => <span key={p.join()} className="process-routes__node" style={pos(p)} />)}
            {focus && last && (
              <span className={`process-routes__end${last[0] > VIEW.w * 0.7 ? ' process-routes__end_left' : ''}`} style={pos(last)}>{focus.outcome}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
