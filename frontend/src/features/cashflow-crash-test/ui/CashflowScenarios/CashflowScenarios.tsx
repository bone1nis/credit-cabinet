import { useRef, useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Slider } from '@alfalab/core-components-slider'
import { Typography } from '@alfalab/core-components-typography'
import { months, useAriaPatch } from '@/shared/lib'
import { debtLoad, debtLoadLimit, type ApplicationForm } from '@/entities/application'
import { CashflowChart, Caption, Card, Hint, LoadBar, SectionTitle, SubTitle } from '@/shared/ui'
import { balanceSeries, day, gapPoint, money } from '../../model/format'
import type { CashflowProjection, CashflowScenario } from '../../model/types'
import { useApplicationCashflow } from '../../model/use-application-cashflow'
import './CashflowScenarios.scss'

function Control({ label, value, max, unit, onChange, disabled }: {
  label: string; value: number; max: number; unit: string; onChange: (value: number) => void; disabled?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  // У ручки слайдера Core DS нет пропса для имени.
  useAriaPatch(ref, '[role="slider"]', { 'aria-label': label })
  return (
    <div className="cashflow-scenarios__control" role="group" aria-label={label} ref={ref}>
      <div className="row-between">
        <Typography.Text view="primary-small" color="secondary">{label}</Typography.Text>
        <Typography.Text view="primary-small" weight="medium">{value} {unit}</Typography.Text>
      </div>
      <Slider min={0} max={max} step={5} value={value} disabled={disabled} onChange={({ value: v }) => onChange(Math.round(v))} />
    </div>
  )
}

const gap = (p: CashflowProjection | null | undefined) =>
  !p ? '—' : p.first_gap_date ? `${money(p.cash_gap)} с ${day(p.first_gap_date)}` : 'не найден'

/** «Что будет с деньгами бизнеса»: три регулятора и сравнение без кредита / с кредитом по условиям заявки или предложения банка. */
export function CashflowScenarios({ applicationId, form }: { applicationId: string; form: ApplicationForm }) {
  const [scenario, setScenario] = useState<CashflowScenario>({ revenueDropPct: 0, expensesGrowthPct: 0, clientDelayDays: 0 })
  const { result, pending, error, retry } = useApplicationCashflow(applicationId, scenario)
  const patch = (value: Partial<CashflowScenario>) => setScenario((s) => ({ ...s, ...value }))
  const withLoan = result?.withLoan.scenario
  const withoutLoan = result?.withoutLoan.scenario
  const signals = result?.withLoan.signals ?? []

  return (
    <Card aria-label="Что будет с деньгами бизнеса" className="cashflow-scenarios">
      <div>
        <SectionTitle>Что будет с деньгами бизнеса</SectionTitle>
        {result && (
          <Hint>
            {result.source === 'statement'
              ? `По операциям выписки${result.periodFrom && result.periodTo ? ` за ${day(result.periodFrom)} — ${day(result.periodTo)}` : ''}`
              : 'Оценка по годовым цифрам анкеты: выписки нет, даты поступлений условны'}
          </Hint>
        )}
      </div>
      <div className="cashflow-scenarios__controls">
        <Control label="Поступления ниже" value={scenario.revenueDropPct} max={50} unit="%" onChange={(v) => patch({ revenueDropPct: v })} />
        <Control label="Расходы выше" value={scenario.expensesGrowthPct} max={50} unit="%" onChange={(v) => patch({ expensesGrowthPct: v })} />
        <Control label="Задержка оплаты крупнейшего клиента" value={scenario.clientDelayDays} max={60} unit="дн." disabled={result ? !result.counterpartiesKnown : false}
          onChange={(v) => patch({ clientDelayDays: v })} />
      </div>
      {result && !result.counterpartiesKnown && <Caption>Задержку клиента можно задать, когда в выписке видны плательщики.</Caption>}
      <span className="sr-only" aria-live="polite">{pending ? 'Пересчитываем…' : ''}</span>

      {error && (
        <Plate view="attention" rounded buttons={[<Button key="r" view="secondary" size={32} onClick={retry}>Повторить</Button>]}>{error}</Plate>
      )}
      {result && !withLoan && <Hint>{result.withLoan.warnings[0] ?? 'Истории операций недостаточно для прогноза денежного потока.'}</Hint>}
      {result && withLoan && (
        <div className={pending ? 'cashflow-scenarios__result cashflow-scenarios__result_pending' : 'cashflow-scenarios__result'}>
          <CashflowChart points={balanceSeries(withLoan)} baseline={balanceSeries(withoutLoan)} gap={gapPoint(withLoan)}
            label="Остаток на счёте" legend={{ main: `С кредитом ${money(result.loanAmount)}`, baseline: 'Без кредита' }} />
          <LoadBar label={`Нагрузка с платежом ${money(result.monthlyPayment)} в месяц`} value={debtLoad(result.monthlyPayment, form)} limit={debtLoadLimit} />
          <table className="cashflow-scenarios__compare">
            <caption className="sr-only">Сравнение без кредита и с кредитом</caption>
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Показатель</span></th>
                <th scope="col">Без кредита</th>
                <th scope="col">С кредитом {money(result.loanAmount)} на {months(result.loanTerm)}</th>
              </tr>
            </thead>
            <tbody>
              <tr><th scope="row">Минимальный остаток</th><td>{money(withoutLoan?.minimum_balance)}</td><td>{money(withLoan.minimum_balance)}</td></tr>
              <tr><th scope="row">Кассовый разрыв</th><td>{gap(withoutLoan)}</td><td>{gap(withLoan)}</td></tr>
              <tr><th scope="row">Платёж по новому кредиту</th><td>—</td><td>{money(result.monthlyPayment)} в месяц</td></tr>
            </tbody>
          </table>
          <details className="cashflow-scenarios__months">
            <summary>Остатки по месяцам</summary>
            <table>
              <thead><tr><th scope="col">Месяц</th><th scope="col">Без кредита</th><th scope="col">С кредитом</th></tr></thead>
              <tbody>
                {withLoan.monthly.map((m, i) => (
                  <tr key={m.month}><th scope="row">{m.month}</th><td>{money(withoutLoan?.monthly[i]?.closing_balance)}</td><td>{money(m.closing_balance)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
          {signals.length > 0 && (
            <div className="stack stack--sm">
              <SubTitle>На что обратить внимание</SubTitle>
              <ul className="ul">{signals.map((s) => <li key={s.id}>{s.explanation}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      <Caption>Сценарная оценка, не решение банка.</Caption>
    </Card>
  )
}
