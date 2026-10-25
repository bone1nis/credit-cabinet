import { Button } from '@alfalab/core-components-button'
import { Status } from '@alfalab/core-components-status'
import './FormTools.scss'

/**
 * Над шагами анкеты: сколько обязательных полей заполнено, переход к первому пустому и демо-заполнение текущего шага.
 * Демо-кнопка ничего не отправляет — только подставляет синтетику в поля, клиент проверяет их сам.
 */
export function FormTools({ filled, total, canJump, onJump, demo }: {
  filled: number
  total: number
  /** Первое пустое поле на уже открытом шаге — туда можно перейти. */
  canJump: boolean
  onJump: () => void
  demo: { company: string; pending: boolean; onFill: () => void } | null
}) {
  const share = total ? filled / total : 0
  return (
    <div className="form-tools">
      <div className="form-tools__progress">
        <span className="form-tools__label">
          Заполнено <b>{filled} из {total}</b> обязательных полей
        </span>
        <span className="form-tools__bar" role="progressbar" aria-label="Заполненность анкеты"
          aria-valuemin={0} aria-valuemax={total} aria-valuenow={filled}>
          <span className="form-tools__fill" style={{ width: `${share * 100}%` }} />
        </span>
        {canJump && filled < total && (
          <Button view="text" size={32} onClick={onJump}>К первому пустому полю</Button>
        )}
      </div>
      {demo && (
        <div className="form-tools__demo">
          <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">Демо</Status>
          <Button view="secondary" size={32} loading={demo.pending} onClick={demo.onFill}>
            Заполнить демо-данными
          </Button>
          <span className="form-tools__hint">{demo.company}</span>
        </div>
      )}
    </div>
  )
}
