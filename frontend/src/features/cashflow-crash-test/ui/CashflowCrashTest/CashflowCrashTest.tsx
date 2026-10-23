import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Input } from '@alfalab/core-components-input'
import { Plate } from '@alfalab/core-components-plate'
import type { ApplicationForm, Product } from '@/entities/application'
import { Caption, Hint, MoneyInput, SubTitle } from '@/shared/ui'
import { ratePercent, rub } from '@/shared/lib'
import { buildCashflowInput, parseHistory, type ScenarioSettings } from '../../model/input'
import type { CashflowHistory, CashflowInput } from '../../model/types'
import { useCashflow } from '../../model/use-cashflow'
import './CashflowCrashTest.scss'

const reliability = { low: 'низкая', medium: 'средняя', high: 'высокая' }
const money = (value: number | null | undefined) => value == null ? 'Недостаточно данных' : rub(Math.round(value))

export function CashflowCrashTest({ form, product, renderAssistant }: { form: ApplicationForm; product: Product; renderAssistant?: (input: CashflowInput) => ReactNode }) {
  const [active, setActive] = useState(false)
  const [history, setHistory] = useState<CashflowHistory | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const [settings, setSettings] = useState<ScenarioSettings>(() => ({
    openingBalance: null, asOfDate: new Date().toLocaleDateString('sv-SE'), rent: 0, purchases: 0,
    revenueDrop: 0, rentGrowth: 0, purchasesGrowth: 0, delayDays: 0, amount: null, term: null,
  }))
  const input = buildCashflowInput(form, product, settings, history)
  const { result, loading, error, retry } = useCashflow(input, active)
  const stress = result?.scenario, base = result?.baseline
  const knownClient = history?.transactions.some(tx => tx.direction === 'income' && tx.counterparty)
  const patch = (values: Partial<ScenarioSettings>) => setSettings(current => ({ ...current, ...values }))
  const field = (key: 'revenueDrop' | 'rentGrowth' | 'purchasesGrowth' | 'delayDays', label: string, max: number) => (
    <Input block size={56} label={label} type="number" min={0} max={max} value={String(settings[key])}
      onChange={event => patch({ [key]: Math.min(max, Math.max(0, Number(event.target.value))) })} />
  )
  async function upload(value: File | undefined) {
    if (!value) return
    setFileError(null)
    try {
      if (value.size > 8 * 1024 * 1024) throw new Error('История должна занимать не более 8 MiB')
      const next = parseHistory(JSON.parse(await value.text()))
      setHistory(next)
      patch({ asOfDate: next.history_end, openingBalance: next.opening_balance ?? null })
    } catch (e) { setFileError(e instanceof Error ? e.message : 'Не удалось прочитать историю') }
  }
  return (
    <details className="cashflow-crash-test" onToggle={event => setActive(event.currentTarget.open)}>
      <summary>Кредитный краш-тест · дополнительно</summary>
      {active && <div className="cashflow-crash-test__body stack u-enter">
        <SubTitle>Что произойдёт с деньгами бизнеса?</SubTitle>
        <Hint>Измените условия бизнеса и сравните денежный остаток с базовым сценарием. Расчёт не меняет анкету, решение банка и предлагаемые условия.</Hint>
        <Plate view="attention" rounded>
          {history ? 'История из JSON используется только для краш-теста; её операции не заменяют финансовые показатели заявки.'
            : 'Пока есть только годовые показатели анкеты: делим их на 12 и распределяем потоки по дням условно. Это оценка по агрегатам, не прогноз по выписке; реальные даты разрывов могут отличаться.'}
        </Plate>
        {!history && <Caption>Допущение: выручка и расходы соответствуют денежным поступлениям и выплатам. При отсрочках оплаты или начислениях используйте историю операций.</Caption>}
        <Caption>Выдача кредита считается сразу потраченной на цель. Ставка из справочника продукта — предварительное допущение: {ratePercent(product.rate)} годовых, без комиссий.</Caption>
        <div className="fgrid">
          <Input block size={56} label="Остаток денег на дату расчёта, ₽" type="number" value={settings.openingBalance === null ? '' : String(settings.openingBalance)}
            onChange={event => patch({ openingBalance: event.target.value === '' ? null : Number(event.target.value) })} />
          <Input block size={56} label="Дата остатка (ГГГГ-ММ-ДД)" value={settings.asOfDate}
            onChange={event => patch({ asOfDate: event.target.value })} />
          {!history && <>
            <MoneyInput label="Аренда в месяц (из общих расходов)" value={settings.rent} onValueChange={value => patch({ rent: value ?? 0 })} />
            <MoneyInput label="Закупки в месяц (из общих расходов)" value={settings.purchases} onValueChange={value => patch({ purchases: value ?? 0 })} />
          </>}
          {field('revenueDrop', 'Снижение поступлений, %', 100)}
          {field('rentGrowth', 'Рост аренды, %', 300)}
          {field('purchasesGrowth', 'Рост закупок, %', 300)}
          {knownClient ? field('delayDays', 'Задержка крупнейшего клиента, дней', 180)
            : <Hint>Для задержки конкретного клиента нужна история с источниками поступлений (counterparty).</Hint>}
          <MoneyInput label="Сумма кредита в сценарии" value={settings.amount ?? form.amount} onValueChange={value => patch({ amount: value })} />
          <Input block size={56} label="Срок в сценарии, месяцев" type="number" min={1} max={360}
            value={String(settings.term ?? form.term ?? '')} onChange={event => patch({ term: event.target.value === '' ? null : Number(event.target.value) })} />
        </div>
        <div className="row-wrap">
          <Button size={40} view="secondary" onClick={() => patch({ revenueDrop: 0, rentGrowth: 0, purchasesGrowth: 0, delayDays: 0, amount: null, term: null })}>Сбросить сценарий</Button>
          <Button size={40} view="secondary" onClick={() => file.current?.click()}>Загрузить историю JSON</Button>
          {history && <Button size={40} view="secondary" onClick={() => setHistory(null)}>Вернуться к агрегатам анкеты</Button>}
          <input className="sr-only" ref={file} type="file" accept=".json,application/json" aria-label="История операций для краш-теста"
            onChange={event => { void upload(event.target.files?.[0]); event.target.value = '' }} />
        </div>
        <Caption>Для JSON нужны transactions, history_start и history_end. Только операционные поступления/расходы в RUB: исключите переводы между своими счетами, выдачи и погашения кредитов. Текущие кредитные платежи берём отдельно из анкеты.</Caption>
        {fileError && <div><Plate view="negative" rounded>{fileError}</Plate></div>}
        {typeof input === 'string' && <Hint>{input}</Hint>}
        {loading && <Hint><span role="status">Пересчитываем денежный поток…</span></Hint>}
        {error && <div data-testid="cashflow-error"><Plate view="attention" rounded>{error} Можно продолжить заполнять анкету. <Button size={32} view="secondary" onClick={retry}>Повторить</Button></Plate></div>}
        {result && <div aria-live="polite" className="stack u-enter">
          <Caption>{result.model.mode === 'aggregate_estimate' ? 'Сценарная оценка по агрегатам — даты потоков условны' : result.model.mode === 'history_forecast' ? 'Прогноз по полным месяцам загруженной истории' : 'Недостаточно данных для расчёта'}</Caption>
          {result.warnings.map((warning, i) => <Plate key={i} view="attention" rounded>{warning}</Plate>)}
          {stress && base && <>
            <div className="cashflow-crash-test__metrics">
              <div><Caption>Минимальный остаток</Caption><b>{money(stress.minimum_balance)}</b><Caption>Изменение к базе: {money(result.delta?.minimum_balance)}</Caption></div>
              <div><Caption>Возможный кассовый разрыв</Caption><b>{money(stress.cash_gap)}</b><Caption>Первый день: {stress.first_gap_date ?? 'не обнаружен'}</Caption></div>
              <div><Caption>Запас после платежей за худший месяц</Caption><b>{money(stress.min_payment_reserve)}</b><Caption>Новый платёж: {money(stress.loan_payment)} / мес.</Caption></div>
            </div>
            <div className="cashflow-crash-test__table"><table>
              <caption>Прогнозные остатки по месяцам</caption>
              <thead><tr><th scope="col">Месяц</th><th scope="col">База</th><th scope="col">Сценарий</th><th scope="col">Запас после платежей</th></tr></thead>
              <tbody>{stress.monthly.map((month, i) => <tr key={month.month}><th scope="row">{month.month}{month.is_partial ? ' (часть)' : ''}</th><td>{money(base.monthly[i]?.closing_balance)}</td><td>{money(month.closing_balance)}</td><td>{money(month.payment_reserve)}</td></tr>)}</tbody>
            </table></div>
            {stress.delayed_counterparty && <Hint>Задерживаются поступления первого прогнозного месяца от «{stress.delayed_counterparty}». За горизонтом: {money(stress.receipts_after_horizon)}.</Hint>}
          </>}
          {result.signals.length > 0 && <section className="stack stack--sm"><SubTitle>Финансовый рентген</SubTitle>
            {result.signals.map(signal => <div key={signal.id}><Hint>{signal.explanation}</Hint>
              <Caption>Период: {typeof signal.period === 'string' ? signal.period : `${signal.period.from} — ${signal.period.to}`} · надёжность: {reliability[signal.reliability]}</Caption>
              <details><summary>Данные сигнала</summary><Caption>{JSON.stringify({ evidence: signal.evidence, values: signal.values })}</Caption><Caption>{signal.reliability_note}</Caption></details>
            </div>)}
          </section>}
          {result.recommendations.length > 0 && <section><SubTitle>Что проверить</SubTitle><ul>{result.recommendations.map((item, i) => <li key={i}>{item.text}</li>)}</ul></section>}
          <details><summary>Метод и ограничения расчёта</summary>
            <Hint>{result.model.mode === 'aggregate_estimate' ? 'Оценка по агрегатам' : result.model.mode === 'history_forecast' ? 'Прогноз по истории' : 'Недостаточно данных'} · {result.model.method ?? 'без модели'}</Hint>
            {result.model.evaluation && <Caption>Проверок: {result.model.evaluation.folds}. MAE baseline: {money(result.model.evaluation.baseline_mae)}, кандидата: {money(result.model.evaluation.candidate_mae)}. {result.model.evaluation.evaluation}</Caption>}
            <ul>{[...result.warnings, ...(result.assumptions ?? []), ...result.limitations].map((text, i) => <li key={i}>{text}</li>)}</ul>
          </details>
          <Caption>Это сценарная оценка денежных потоков, не банковский скоринг и не вероятность одобрения. Запас рассчитан без накопленного остатка. Отсутствие сигналов не гарантирует отсутствие рисков.</Caption>
          {typeof input !== 'string' && renderAssistant?.(input)}
        </div>}
      </div>}
    </details>
  )
}
