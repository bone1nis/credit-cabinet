import { useEffect, useRef, useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Checkbox } from '@alfalab/core-components-checkbox'
import { Plate } from '@alfalab/core-components-plate'
import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import { DocumentMIcon } from '@alfalab/icons-glyph/DocumentMIcon'
import { CashflowCrashTest } from '@/features/cashflow-crash-test'
import { ResultAssistant } from '@/features/result-assistant'
import {
  STATEMENT_EXTENSIONS,
  checkFile,
  extractStatement,
  statementPatch,
  fileRepository,
  monthlyNetFlow,
  type StatementExtraction,
} from '@/entities/application'
import { Caption, FieldError, Hint, MoneyInput, Note, SectionTitle, SkeletonLines, SubTitle } from '@/shared/ui'
import { rub } from '@/shared/lib'
import type { StepProps } from '../types'
import './FinanceStep.scss'

type Phase = 'idle' | 'processing' | 'review' | 'applied' | 'dismissed'

const rows = [
  { key: 'revenue', label: 'Выручка за 12 месяцев' },
  { key: 'expenses', label: 'Расходы за 12 месяцев' },
  { key: 'payments', label: 'Платежи по кредитам в месяц' },
] as const

export function FinanceStep({ form, product, errors, update, setDocument, documents }: StepProps) {
  const [phase, setPhase] = useState<Phase>(Object.keys(form.fromStatement).length ? 'applied' : 'idle')
  const [selected, setSelected] = useState({ revenue: true, expenses: true, payments: true })
  const [fileError, setFileError] = useState<string | null>(null)
  const [result, setResult] = useState<StatementExtraction | null>(null)
  const controller = useRef<AbortController | null>(null)
  const busy = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort() } }, [])
  const inputRef = useRef<HTMLInputElement>(null)
  const net = monthlyNetFlow(form)
  const fromCount = documents.statement ? Object.keys(form.fromStatement).length : 0

  async function start(file: File | undefined) {
    if (!file || busy.current) return
    const problem = checkFile(file, STATEMENT_EXTENSIONS)
    if (problem) return setFileError(problem)
    setFileError(null)
    setResult(null)
    busy.current = true
    setPhase('processing')
    controller.current = new AbortController()
    try {
      const saved = await fileRepository.upload(file)
      if (!mounted.current) return
      setDocument('statement', { ...saved, origin: 'statement_autofill' })
      const extracted = await extractStatement(saved.id, controller.current.signal)
      if (!mounted.current) return
      setResult(extracted)
      setSelected({ revenue: extracted.fields.revenue.value !== null, expenses: extracted.fields.expenses.value !== null, payments: extracted.fields.payments.value !== null })
      setPhase('review')
    } catch (e) {
      if (!mounted.current) return
      setFileError(e instanceof Error ? e.message : 'Не удалось загрузить выписку')
      setPhase('idle')
    } finally { busy.current = false }
  }

  function apply() {
    if (!result) return
    const patch = statementPatch(form, result, selected)
    if (!Object.keys(patch).length) return setPhase('dismissed')
    update(patch, ...Object.keys(patch))
    setPhase('applied')
  }

  const hint = (key: 'revenue' | 'expenses' | 'payments', fallback: string) =>
    documents.statement && form.fromStatement[key] ? 'Из выписки — проверьте значение' : fallback
  const field = (key: 'revenue' | 'expenses' | 'debt' | 'payments') => ({
    value: form[key],
    error: errors[key],
    onValueChange: (value: number | null) => {
      // Ручная правка снимает пометку «из выписки».
      const fromStatement = { ...form.fromStatement }
      if (key !== 'debt') delete fromStatement[key]
      update({ [key]: value, fromStatement }, key)
    },
  })

  return (
    <>
      <div className="stack stack--sm">
        <SectionTitle>Финансовые показатели</SectionTitle>
        <Hint>За последние 12 месяцев. Достаточно округлённых значений.</Hint>
      </div>

      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        accept={STATEMENT_EXTENSIONS.map((e) => `.${e}`).join(',')}
        data-testid="file-input-autofill"
        onChange={(e) => {
          void start(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      {(phase === 'idle' || (phase === 'applied' && fromCount === 0)) && (
        <div className="client-form__autofill">
          <div className="client-form__autofillIcon" aria-hidden>
            <DocumentMIcon />
          </div>
          <div className="client-form__autofillBody">
            <div className="row-wrap">
              <SubTitle>Заполнить из выписки</SubTitle>
              <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">
                Дополнительно
              </Status>
            </div>
            <Hint>
              Загрузите выписку за 12 месяцев (PDF, фото или файл обмена 1С .txt) и проверьте найденные значения. Файл появится на шаге «Документы». Поля можно заполнить и вручную.
            </Hint>
          </div>
          <Button view="secondary" size={40} onClick={() => inputRef.current?.click()}>
            Загрузить выписку
          </Button>
        </div>
      )}
      <FieldError>{fileError ?? undefined}</FieldError>

      {phase === 'processing' && (
        <div className="client-form__autofill" aria-busy="true">
          <div className="client-form__autofillBody">
            <SubTitle>Читаем выписку</SubTitle>
            <Typography.Text view="primary-medium" color="secondary" role="status">
              Читаем документ. Можно продолжать заполнять поля вручную…
            </Typography.Text>
            <SkeletonLines />
          </div>
        </div>
      )}

      {phase === 'review' && result && (
        <div className={`client-form__autofill client-form__autofillReview`}>
          <div>
            <SubTitle>Проверьте значения из выписки</SubTitle>
            <Hint>Отметьте, что подставить в анкету. Остальное останется как есть.</Hint>
            <Caption>{result.source === 'demo' ? 'Демонстрационные значения' : result.source === 'parser' ? 'Разобрано по формату обмена 1С (без ML)' : `Извлечено моделью ${result.model}`} · период: {result.periodFrom ?? 'не определён'} — {result.periodTo ?? 'не определён'}</Caption>
          </div>
          {result.warnings.length > 0 && <Plate view="attention" rounded>{result.warnings.join(' ')}</Plate>}
          <table className="client-form__autofillTable">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Применить</span></th>
                <th scope="col">Поле анкеты</th>
                <th scope="col">Сейчас</th>
                <th scope="col">Из выписки</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>
                    <Checkbox
                      size={24}
                      checked={selected[row.key]}
                      disabled={result.fields[row.key].value === null}
                      aria-label={`Подставить: ${row.label}`}
                      onChange={(_, { checked }) => setSelected((s) => ({ ...s, [row.key]: checked }))}
                    />
                  </td>
                  <td>
                    <Typography.Text view="primary-medium" weight="medium" tag="div">{row.label}</Typography.Text>
                    <Caption>{result.fields[row.key].evidence || 'Источник не найден'}{result.fields[row.key].page !== null ? ` · стр. ${result.fields[row.key].page}` : ''}</Caption>
                  </td>
                  <td data-label="Сейчас" className="nowrap">{form[row.key] !== null ? rub(form[row.key] as number) : '—'}</td>
                  <td data-label="Из выписки" className="nowrap"><b>{result.fields[row.key].value !== null ? rub(result.fields[row.key].value!) : 'Не найдено'}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Caption>Найденные суммы могут содержать ошибки. Сверьте период и источник с документом. Не найденные показатели заполните вручную; оборот по счёту не всегда равен выручке.</Caption>
          <div className="row-wrap">
            <Button view="primary" size={40} onClick={apply}>Применить выбранные</Button>
            <Button view="secondary" size={40} onClick={() => setPhase('dismissed')}>Не применять</Button>
          </div>
        </div>
      )}

      {phase === 'applied' && fromCount > 0 && (
        <Plate view="positive" rounded>
          {`Из выписки подставлено значений: ${fromCount || 0}. Проверьте их — поля можно исправить.`}
        </Plate>
      )}

      {phase === 'dismissed' && (
        <div className="client-form__autofill">
          <div className="client-form__autofillBody">
            <Hint>
              {documents.statement
                ? 'Выписка загружена и приложена к документам, значения не применены.'
                : 'Значения не применены.'}
            </Hint>
          </div>
          {result && <Button view="secondary" size={40} onClick={() => setPhase('review')}>Показать значения</Button>}
        </div>
      )}

      <div className="fgrid">
        <MoneyInput
          label="Выручка за 12 месяцев"
          hint={errors.revenue ? undefined : hint('revenue', 'Все поступления от покупателей, без НДС')}
          {...field('revenue')}
        />
        <MoneyInput
          label="Расходы за 12 месяцев"
          hint={errors.expenses ? undefined : hint('expenses', 'Зарплаты, аренда, сырьё, налоги')}
          {...field('expenses')}
        />
        <MoneyInput
          label="Остаток долга по кредитам и лизингу"
          hint={errors.debt ? undefined : 'Во всех банках и лизинговых компаниях. Нет долга — укажите 0'}
          {...field('debt')}
        />
        <MoneyInput
          label="Платежи по ним в месяц"
          hint={errors.payments ? undefined : hint('payments', 'Сумма ежемесячных платежей. Нет — укажите 0')}
          {...field('payments')}
        />
      </div>

      <Note variant="calc">
        <span aria-live="polite" data-testid="net-flow" title="Среднее за месяц до платежей по кредитам: (выручка − расходы) / 12">
          {net === null ? (
            <>Остаётся после расходов: <b>недостаточно данных</b></>
          ) : net > 0 ? (
            <>Остаётся после расходов ≈ <b className="nowrap">{rub(Math.round(net))}</b> в месяц</>
          ) : (
            <>Расходы {net === 0 ? 'равны выручке' : 'больше выручки'}: <b className="nowrap">{rub(Math.round(net))}</b> в месяц</>
          )}
        </span>
      </Note>
      <CashflowCrashTest form={form} product={product} renderAssistant={financialData => <ResultAssistant source={{ kind: 'cashflow', financialData }} />} />
    </>
  )
}
