import { Typography } from '@alfalab/core-components-typography'
import { Card, SectionTitle } from '@/shared/ui'
import { categoryLabel, confirmationLabel, diagnosisCopy, fieldLabel, visibleObstacles } from '../../model/diagnosis-copy'
import type { NavigatorDiagnosis } from '../../model/types'
import './DiagnosisBlock.scss'

/**
 * Что мешает заявке. Клиент видит разрешённое шаблонное объяснение, что можно сделать и что не поможет;
 * сотрудник — те же причины с группой и подтверждённостью (технический код — в подсказке). Показывается только актуальная диагностика.
 */
export function DiagnosisBlock({ navigator, audience }: { navigator: NavigatorDiagnosis | null | undefined; audience: 'client' | 'bank' }) {
  const obstacles = visibleObstacles(navigator)
  if (!obstacles.length) return null
  return (
    <Card aria-label="Диагностика заявки">
      <SectionTitle>{audience === 'client' ? 'Что мешает заявке' : 'Диагностика исходного запроса'}</SectionTitle>
      <ul className="diagnosis-block__list">
        {obstacles.map((o, i) => {
          const copy = diagnosisCopy(o)
          return (
            <li key={`${o.code}-${i}`} className="diagnosis-block__item" data-obstacle={o.code}>
              <Typography.Text view="primary-large" weight="bold" tag="div">{copy.title}</Typography.Text>
              <Typography.Text view="primary-medium" tag="p">{o.message}</Typography.Text>
              {o.fields.length > 0 && (
                <div className="diagnosis-block__fields">
                  {audience === 'client' ? 'Что уточнить' : 'Поля'}: {o.fields.map(fieldLabel).join(', ')}
                </div>
              )}
              {audience === 'client' ? (
                <div className="diagnosis-block__pair">
                  <div><div className="diagnosis-block__label">Что можно сделать</div><Typography.Text view="primary-medium" tag="p">{copy.action}</Typography.Text></div>
                  <div><div className="diagnosis-block__label">Что не поможет</div><Typography.Text view="primary-medium" tag="p">{copy.wontHelp}</Typography.Text></div>
                </div>
              ) : (
                <div className="diagnosis-block__meta" title={`Код проверки: ${o.code}`}>Группа: {categoryLabel[o.category]} · {confirmationLabel[o.confirmation]}</div>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
