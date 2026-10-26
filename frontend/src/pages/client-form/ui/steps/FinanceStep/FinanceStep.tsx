import { useEffect, useRef, useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Checkbox } from '@alfalab/core-components-checkbox'
import { Plate } from '@alfalab/core-components-plate'
import { Textarea } from '@alfalab/core-components-textarea'
import { Typography } from '@alfalab/core-components-typography'
import { DocumentMIcon } from '@alfalab/icons-glyph/DocumentMIcon'
import { CashflowSummary } from '@/features/cashflow-crash-test'
import {
  STATEMENT_EXTENSIONS,
  checkFile,
  extractStatement,
  demoStatementFile,
  fetchDemoFile,
  requestAccountTurnover,
  saveStatementText,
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

export function FinanceStep({ applicationId, form, errors, update, setDocument, documents }: StepProps) {
  const [phase, setPhase] = useState<Phase>(Object.keys(form.fromStatement).length ? 'applied' : 'idle')
  const [selected, setSelected] = useState({ revenue: true, expenses: true, payments: true })
  const [fileError, setFileError] = useState<string | null>(null)
  const [result, setResult] = useState<StatementExtraction | null>(null)
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const controller = useRef<AbortController | null>(null)
  const busy = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort() } }, [])
  const inputRef = useRef<HTMLInputElement>(null)
  const net = monthlyNetFlow(form)
  const demoStatement = demoStatementFile(form.inn)
  const fromCount = documents.statement ? Object.keys(form.fromStatement).length : 0

  // Файл выписки или вставленный текст в формате 1С: дальше общий путь — сохранить, разобрать, показать на проверку.
  async function start(source: { file?: File; text?: string; turnover?: boolean }) {
    const { file, text, turnover } = source
    if ((!file && !text?.trim() && !(turnover && applicationId)) || busy.current) return
    const problem = file ? checkFile(file, STATEMENT_EXTENSIONS) : null
    if (problem) return setFileError(problem)
    setFileError(null)
    setResult(null)
    busy.current = true
    setPhase('processing')
    controller.current = new AbortController()
    try {
      const saved = turnover ? await requestAccountTurnover(applicationId!) : file ? await fileRepository.upload(file) : await saveStatementText(text!)
      if (!mounted.current) return
      setDocument('statement', { ...saved, origin: turnover ? 'bank_turnover' : 'statement_autofill' })
      const extracted = await extractStatement(saved.id, controller.current.signal)
      if (!mounted.current) return
      setResult(extracted)
      setSelected({ revenue: extracted.fields.revenue.value !== null, expenses: extracted.fields.expenses.value !== null, payments: extracted.fields.payments.value !== null })
      setPhase('review')
      setPasting(false)
      setPasted('')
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

  const fromBank = documents.statement?.origin === 'bank_turnover'
  const sourceLabel = fromBank ? 'Из оборотов по счёту в Альфа-Банке' : 'Из файла выписки 1С'
  const hint = (key: 'revenue' | 'expenses' | 'payments', fallback: string) =>
    documents.statement && form.fromStatement[key] ? `${sourceLabel} — проверьте значение` : fallback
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
          void start({ file: e.target.files?.[0] })
          e.target.value = ''
        }}
      />

      {(phase === 'idle' || (phase === 'applied' && fromCount === 0)) && (
        <div className="client-form__autofill client-form__autofillCompact u-enter">
          <div className="client-form__autofillIcon" aria-hidden>
            <DocumentMIcon />
          </div>
          <div className="client-form__autofillBody">
            {applicationId && (
              <div className="client-form__autofillMain">
                <Button view="primary" size={40} onClick={() => void start({ turnover: true })}>
                  Взять обороты по счёту в Альфа-Банке
                </Button>
                <Hint>За последние 12 месяцев, значения проверите перед подстановкой</Hint>
              </div>
            )}
            <Typography.Text tag="p" view="primary-medium">
              Счёт в другом банке? Загрузите файл выписки для 1С или вставьте его текст
            </Typography.Text>
          </div>
          <Button view="secondary" size={40} onClick={() => inputRef.current?.click()}>
            Загрузить файл
          </Button>
          {demoStatement && (
            <Button view="text" size={40} onClick={() => void fetchDemoFile(demoStatement).then((file) => start({ file })).catch((e) => setFileError(e instanceof Error ? e.message : 'Не удалось получить демо-файл'))}>
              Демо-выписка 1С
            </Button>
          )}
          <Button view="text" size={40} aria-expanded={pasting} onClick={() => setPasting((v) => !v)}>
            Вставить текст
          </Button>
          {pasting && (
            <div className="client-form__autofillPaste u-enter">
              <Textarea
                block
                minRows={4}
                maxRows={10}
                label="Вставьте текст выписки"
                aria-label="Вставьте текст выписки"
                hint="Текст файла обмена 1С: начинается со строки 1CClientBankExchange"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
              <div><Button view="secondary" size={40} disabled={!pasted.trim()} onClick={() => void start({ text: pasted })}>Разобрать текст</Button></div>
            </div>
          )}
        </div>
      )}
      <FieldError>{fileError ?? undefined}</FieldError>

      {phase === 'processing' && (
        <div className="client-form__autofill u-enter" aria-busy="true">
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
        <div className="client-form__autofill client-form__autofillReview u-enter">
          <div>
            <SubTitle>Проверьте значения из выписки</SubTitle>
            <Hint>Отметьте, что подставить в анкету. Остальное останется как есть.</Hint>
            <Caption>{result.source === 'demo' ? 'Демонстрационные значения' : result.source === 'parser' ? sourceLabel : `Извлечено моделью ${result.model}`} · период: {result.periodFrom ?? 'не определён'} — {result.periodTo ?? 'не определён'}</Caption>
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
        <Plate view="positive" rounded className="u-enter">
          {`Из выписки подставлено значений: ${fromCount || 0}. Проверьте их — поля можно исправить.`}
        </Plate>
      )}

      {phase === 'dismissed' && (
        <div className="client-form__autofill u-enter">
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

      {/* Итог стресс-теста следует за полями: с выпиской — по её операциям, без неё — по годовым цифрам. Сценарии — в карточке заявки. */}
      {applicationId && form.revenue !== null && form.revenue > 0 && form.expenses !== null && (
        <CashflowSummary
          applicationId={applicationId}
          statementFileId={documents.statement?.id ?? null}
          inputs={{ revenue: form.revenue, expenses: form.expenses, payments: form.payments, amount: form.amount, term: form.term }}
        />
      )}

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
    </>
  )
}
