import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Typography } from '@alfalab/core-components-typography'
import { Hint } from '@/shared/ui'
import { useApplicationCashflow } from '../../model/use-application-cashflow'
import { day, money } from '../../model/format'
import './CashflowSummary.scss'

const calm = { revenueDropPct: 0, expensesGrowthPct: 0, clientDelayDays: 0 }

/** Короткий итог стресс-теста после подтверждения значений из выписки: остаток и разрыв с кредитом по условиям заявки. */
export function CashflowSummary({ applicationId, statementFileId }: { applicationId: string; statementFileId: string | null }) {
  const { result, pending, error, retry } = useApplicationCashflow(applicationId, calm, statementFileId)
  const projection = result?.withLoan.scenario
  return (
    <div className="cashflow-summary u-enter" aria-live="polite">
      {error ? (
        <Plate view="attention" rounded buttons={[<Button key="r" view="secondary" size={32} onClick={retry}>Повторить</Button>]}>
          {error} Анкету можно заполнить дальше.
        </Plate>
      ) : !result ? (
        <Hint>{pending ? 'Считаем денежный поток по операциям выписки…' : ''}</Hint>
      ) : !projection ? (
        <Hint>{result.withLoan.warnings[0] ?? 'Истории операций недостаточно для прогноза денежного потока.'}</Hint>
      ) : (
        <div className={pending ? 'cashflow-summary__body cashflow-summary__body_pending' : 'cashflow-summary__body'}>
          <Typography.Text view="primary-medium" tag="p">
            Минимальный остаток за {projection.monthly.length} мес.: <b className="nowrap">{money(projection.minimum_balance)}</b>
            {' · '}Кассовый разрыв: <b>{projection.first_gap_date ? `с ${day(projection.first_gap_date)}` : 'не найден'}</b>
          </Typography.Text>
          <Hint>С платежом по заявке {money(result.monthlyPayment)} в месяц. Сценарии — в карточке заявки после отправки.</Hint>
        </div>
      )}
    </div>
  )
}
