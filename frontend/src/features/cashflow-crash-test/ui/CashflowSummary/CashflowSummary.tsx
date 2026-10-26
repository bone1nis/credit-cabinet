import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Typography } from '@alfalab/core-components-typography'
import { CashflowChart, Hint } from '@/shared/ui'
import { useApplicationCashflow } from '../../model/use-application-cashflow'
import { balanceSeries, gapPoint, money } from '../../model/format'
import type { CashflowInputs } from '../../model/types'
import './CashflowSummary.scss'

const calm = { revenueDropPct: 0, expensesGrowthPct: 0, clientDelayDays: 0 }

/**
 * Короткий итог стресс-теста на шаге «Финансы»: остаток и разрыв с кредитом по условиям заявки.
 * Пересчитывается при правке полей (inputs); с выпиской — по её операциям, без неё — по годовым цифрам.
 */
export function CashflowSummary({ applicationId, statementFileId, inputs }: {
  applicationId: string
  statementFileId: string | null
  inputs: CashflowInputs
}) {
  const { result, pending, error, retry } = useApplicationCashflow(applicationId, calm, statementFileId, inputs)
  const projection = result?.withLoan.scenario
  return (
    <div className="cashflow-summary u-enter" aria-live="polite">
      {error ? (
        <Plate view="attention" rounded buttons={[<Button key="r" view="secondary" size={32} onClick={retry}>Повторить</Button>]}>
          {error} Анкету можно заполнить дальше.
        </Plate>
      ) : !result ? (
        <Hint>{pending ? 'Считаем денежный поток…' : ''}</Hint>
      ) : !projection ? (
        <Hint>{result.withLoan.warnings[0] ?? 'Истории операций недостаточно для прогноза денежного потока.'}</Hint>
      ) : (
        <div className={pending ? 'cashflow-summary__body cashflow-summary__body_pending' : 'cashflow-summary__body'}>
          <div className="cashflow-summary__head">
            <span className="cashflow-summary__eyebrow">Денежный поток с кредитом</span>
            <Typography.Text view="primary-medium" tag="p">
              Минимальный остаток за {projection.monthly.length} мес.: <b className="nowrap cashflow-summary__value">{money(projection.minimum_balance)}</b>
            </Typography.Text>
          </div>
          <CashflowChart points={balanceSeries(projection)} gap={gapPoint(projection)} label="Остаток на счёте с кредитом" />
          <Hint>
            {result.source === 'statement'
              ? 'По датам операций выписки, суммы приведены к выручке и расходам в полях ниже.'
              : 'Оценка по выручке и расходам в полях ниже: остаток на начало — 0, поступления равномерные. Загрузите выписку для точного графика.'}
          </Hint>
          <Hint>С платежом по заявке {money(result.monthlyPayment)} в месяц. Сценарии — в карточке заявки после отправки.</Hint>
        </div>
      )}
    </div>
  )
}
