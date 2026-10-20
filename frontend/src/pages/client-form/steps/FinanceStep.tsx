import { useRef, useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Checkbox } from '@alfalab/core-components-checkbox'
import { Plate } from '@alfalab/core-components-plate'
import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import { DocumentMIcon } from '@alfalab/icons-glyph/DocumentMIcon'
import {
  ACCEPTED_EXTENSIONS,
  checkFile,
  demoStatementValues,
  fileRepository,
  monthlyNetFlow,
  type ApplicationForm,
} from '@/entities/application'
import { Caption, FieldError, Hint, MoneyInput, Note, SectionTitle, SubTitle } from '@/shared/ui'
import { rub } from '@/shared/lib'
import type { StepProps } from './types'

type Phase = 'idle' | 'processing' | 'review' | 'applied' | 'dismissed'

const rows = [
  { key: 'revenue', label: 'Выручка за 12 месяцев', source: 'Поступления от покупателей, окт 2025 — сен 2026' },
  { key: 'expenses', label: 'Расходы за 12 месяцев', source: 'Списания, кроме платежей по кредиту' },
  { key: 'payments', label: 'Платежи по кредитам в месяц', source: 'Регулярные списания в пользу банка' },
] as const

export function FinanceStep({ form, errors, update, setDocument, documents }: StepProps) {
  const [phase, setPhase] = useState<Phase>(Object.keys(form.fromStatement).length ? 'applied' : 'idle')
  const [selected, setSelected] = useState({ revenue: true, expenses: true, payments: true })
  const [fileError, setFileError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const net = monthlyNetFlow(form)
  const fromCount = Object.keys(form.fromStatement).length

  async function start(file: File | undefined) {
    if (!file) return
    const problem = checkFile(file)
    if (problem) return setFileError(problem)
    setFileError(null)
    setPhase('processing')
    try {
      const saved = await fileRepository.upload(file)
      setDocument('statement', { ...saved, origin: 'statement-autofill' })
      // Распознавание не выполняется: ниже — фиксированные демонстрационные значения.
      setPhase('review')
    } catch (e) {
      setFileError(e instanceof Error ? e.message : 'Не удалось загрузить выписку')
      setPhase('idle')
    }
  }

  function apply() {
    const patch: Partial<ApplicationForm> = {}
    const fromStatement: ApplicationForm['fromStatement'] = {}
    for (const row of rows) {
      if (selected[row.key]) {
        patch[row.key] = demoStatementValues[row.key]
        fromStatement[row.key] = true
      }
    }
    if (!Object.keys(fromStatement).length) return setPhase('dismissed')
    update({ ...patch, fromStatement }, ...Object.keys(fromStatement))
    setPhase('applied')
  }

  const hint = (key: 'revenue' | 'expenses' | 'payments', fallback: string) =>
    form.fromStatement[key] ? 'Из выписки — проверьте значение' : fallback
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
        accept={ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(',')}
        data-testid="file-input-autofill"
        onChange={(e) => {
          void start(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      {phase === 'idle' && (
        <div className="autofill">
          <div className="autofill__icon" aria-hidden>
            <DocumentMIcon />
          </div>
          <div className="autofill__body">
            <div className="row-wrap">
              <SubTitle>Заполнить из выписки</SubTitle>
              <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">
                Дополнительно · демо
              </Status>
            </div>
            <Hint>
              Загрузите выписку по расчётному счёту — предложим значения, а вы проверите их перед применением. Распознавание в демо не
              выполняется: предлагаются тестовые значения. Поля можно заполнить и вручную.
            </Hint>
          </div>
          <Button view="secondary" size={40} onClick={() => inputRef.current?.click()}>
            Загрузить выписку
          </Button>
        </div>
      )}
      <FieldError>{fileError ?? undefined}</FieldError>

      {phase === 'processing' && (
        <div className="autofill" aria-busy="true">
          <div className="autofill__body">
            <SubTitle>Читаем выписку</SubTitle>
            <Typography.Text view="primary-medium" color="secondary" role="status">
              Загружаем файл…
            </Typography.Text>
          </div>
        </div>
      )}

      {phase === 'review' && (
        <div className="autofill autofill--review">
          <div>
            <SubTitle>Проверьте значения из выписки</SubTitle>
            <Hint>Отметьте, что подставить в анкету. Остальное останется как есть.</Hint>
          </div>
          <table className="autofill__table">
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
                      aria-label={`Подставить: ${row.label}`}
                      onChange={(_, { checked }) => setSelected((s) => ({ ...s, [row.key]: checked }))}
                    />
                  </td>
                  <td>
                    <Typography.Text view="primary-medium" weight="medium" tag="div">{row.label}</Typography.Text>
                    <Caption>{row.source}</Caption>
                  </td>
                  <td className="nowrap">{form[row.key] !== null ? rub(form[row.key] as number) : '—'}</td>
                  <td className="nowrap"><b>{rub(demoStatementValues[row.key])}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Caption>В демо распознавание не выполняется: значения тестовые и показаны для проверки сценария.</Caption>
          <div className="row-wrap">
            <Button view="primary" size={40} onClick={apply}>Применить выбранные</Button>
            <Button view="secondary" size={40} onClick={() => setPhase('dismissed')}>Не применять</Button>
          </div>
        </div>
      )}

      {phase === 'applied' && (
        <Plate view="positive" rounded>
          {`Из выписки подставлено значений: ${fromCount || 0}. Проверьте их — поля можно исправить.`}
        </Plate>
      )}

      {phase === 'dismissed' && (
        <div className="autofill">
          <div className="autofill__body">
            <Hint>
              {documents.statement
                ? 'Выписка загружена и приложена к документам, значения не применены.'
                : 'Значения не применены.'}
            </Hint>
          </div>
          <Button view="secondary" size={40} onClick={() => setPhase('review')}>Показать значения</Button>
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

      {net !== null && net > 0 && (
        <Note variant="calc">
          Остаётся после расходов ≈ <b className="nowrap">{rub(net)}</b> в месяц. Из этой суммы банк оценит, посилен ли платёж по кредиту.
        </Note>
      )}
    </>
  )
}
