import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Steps } from '@alfalab/core-components-steps'
import { Typography } from '@alfalab/core-components-typography'
import { ChevronLeftMIcon } from '@alfalab/icons-glyph/ChevronLeftMIcon'
import {
  applicationCommands,
  demoDocumentFile,
  demoStatementFile,
  fetchDemoFile,
  fileRepository,
  formCompleteness,
  formSteps,
  products,
  requestedPayment,
  splitServerFields,
  stepProgress,
  validateStep,
  type Application,
  type ApplicationForm,
  type Attachment,
  type DocumentKey,
  type DraftPayload,
} from '@/entities/application'
import { useDemoRun } from '@/entities/demo'
import { lookupCompany } from '@/features/company-lookup'
import { ApiError } from '@/shared/api'
import { rub, sharePercent, time, useAriaPatch, useErrorDescriptions, useMediaQuery, useOperation } from '@/shared/lib'
import { FieldError, Hint, Page, PageHead, useLinkProps, useToast } from '@/shared/ui'
import { CompanyStep } from '../steps/CompanyStep'
import { DocumentsStep } from '../steps/DocumentsStep'
import { FinanceStep } from '../steps/FinanceStep'
import { ParametersStep } from '../steps/ParametersStep'
import { ReviewStep } from '../steps/ReviewStep'
import { FormTools } from '../FormTools'
import { PrecheckBlock } from '../PrecheckBlock'
import { SummaryAside } from '../SummaryAside'
import { demoFill, emptyDocumentSlots, pickDemoCompany } from '../../model/demo-fill'
import { resolveFormStep } from '../../model/form-step'
import { useShownQuote } from '../../model/shown-quote'
import { useWhatIf, type WhatIfState } from '../../model/use-what-if'
import './DraftEditor.scss'

const progressLabel = { empty: 'не начат', partial: 'заполнен частично', complete: 'заполнен' } as const

const payloadOf = (s: Pick<DraftPayload, 'product' | 'form' | 'documents' | 'step' | 'maxStep'>): DraftPayload => ({
  product: s.product,
  form: s.form,
  documents: s.documents,
  step: s.step,
  maxStep: s.maxStep,
})
// «Несохранённые изменения» — только данные анкеты: переход между шагами (step/maxStep) сам по себе ничего не меняет.
const contentOf = (s: Pick<DraftPayload, 'product' | 'form' | 'documents'>) =>
  JSON.stringify({ product: s.product, form: s.form, documents: s.documents })
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function DraftEditor({ initial }: { initial: Application }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const link = useLinkProps()
  const toast = useToast()
  const formRef = useRef<HTMLDivElement>(null)
  const stepsRef = useRef<HTMLElement>(null)
  // Иконки состояния шагов в Core Steps — картинки без текста; состояние уже сообщает скрытая подпись шага.
  useAriaPatch(stepsRef, 'svg[role="img"]', { 'aria-hidden': 'true' })
  // Тексты ошибок Core не связаны с полями — связываем для скринридеров.
  useErrorDescriptions(formRef)

  const [values, setDraft] = useState(() => payloadOf(initial))
  const step = resolveFormStep(params.get('step'), values.step, values.maxStep)
  const draft = { ...values, step }
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [errorStep, setErrorStep] = useState(step)
  const [attempted, setAttempted] = useState(false)
  const [focusTick, setFocusTick] = useState(0)
  /** Что сохранено на сервере: версия и время. */
  const savedVersion = useRef(initial.version)
  const [savedPayload, setSavedPayload] = useState(() => contentOf(initial))
  const [savedAt, setSavedAt] = useState<string | null>(initial.version > 0 ? initial.updatedAt : null)
  const [persisted, setPersisted] = useState(initial.version > 0)
  const [savedCalculation, setSavedCalculation] = useState(() => payloadOf(initial))

  const product = products[draft.product]
  // Шаг 1 — слайдеры с паузой 400 мс; шаги 4–5 — один расчёт по сохранённым данным (после согласия — полная предварительная проверка).
  const whatIf = useWhatIf(initial.id, product, draft.form, savedCalculation, persisted, step === 1 || step >= 4, step === 1 ? 400 : 0, step >= 4)
  // Одна цифра платежа на всех шагах: сводка и мобильная строка берут её отсюда.
  const quote = useShownQuote(product, draft.form, whatIf,
    draft.form.amount && draft.form.term ? requestedPayment(draft.form, product.id, product.rate) : null)
  const dirty = contentOf(draft) !== savedPayload
  const progress = formSteps.map((_, i) => stepProgress(i + 1, draft.product, draft.form, draft.documents))
  const completeness = formCompleteness(draft.product, draft.form, draft.documents)
  const demoRun = useDemoRun()
  // Широкий экран — навигация шагов столбцом слева (v6); уже — горизонтальная шкала над формой.
  const wideSteps = useMediaQuery('(min-width: 1024px)')
  const demoCompany = pickDemoCompany(draft.product, demoRun?.companyInn)
  const [demoPending, setDemoPending] = useState(false)

  // Старые ссылки восстанавливают сохранённый шаг; URL не открывает ещё не пройденные шаги.
  useEffect(() => {
    if (params.get('step') === String(step)) return
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('step', String(step))
      return next
    }, { replace: true })
  }, [params, setParams, step])

  const navigateStep = (target: number) => {
    if (target === step) return
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('step', String(target))
      return next
    })
  }

  // После неудачной проверки переводим фокус на первое поле с ошибкой.
  useEffect(() => {
    if (!focusTick) return
    const root = formRef.current
    const target =
      root?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      (root?.querySelector('[data-field-error]') ? root.querySelector<HTMLElement>('input[type="checkbox"], [data-doc-slot] button') : null)
    target?.focus()
  }, [focusTick])

  // Иконки, которые уже есть при открытии, не анимируются: появление (scale + opacity) — только у новых отметок шага.
  useLayoutEffect(() => {
    stepsRef.current?.querySelectorAll("[class*='steps__option'] > *").forEach((icon) => icon.setAttribute('data-static', ''))
  }, [])

  // Смена шага: если шкала ушла вверх за экран — возвращаем её и начало шага в зону видимости и переводим фокус на заголовок.
  // При первом открытии страницы не прокручиваем; фокус на поле с ошибкой (focusTick) при смене шага не возникает.
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    const steps = stepsRef.current
    if (!steps || steps.getBoundingClientRect().top >= 0) return
    steps.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' })
    const heading = formRef.current?.querySelector<HTMLElement>('h2')
    if (heading && !formRef.current?.contains(document.activeElement)) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
  }, [step])

  const persist = async (next: DraftPayload, operationId: string) => {
    const result = await applicationCommands.saveDraft(initial.id, next, {
      expectedVersion: savedVersion.current,
      operationId,
    })
    savedVersion.current = result.version
    setSavedPayload(contentOf({ ...next, form: result.form, documents: result.documents }))
    setDraft((d) => (JSON.stringify({ ...d, step: next.step }) === JSON.stringify(next) ? payloadOf(result) : d))
    setSavedAt(result.updatedAt)
    setPersisted(true)
    setSavedCalculation(payloadOf(result))
    return result
  }

  /**
   * Серверный 400 с fields подсвечивает поля текущего шага и переводит на них фокус.
   * Без подходящих полей (техническая ошибка, чужой шаг) возвращает false: тогда показывается текст ошибки.
   */
  const showServerFields = (e: unknown) => {
    if (!(e instanceof ApiError) || e.status !== 400 || !e.fields) return false
    const { matched, rest } = splitServerFields(draft.step, e.fields)
    if (!Object.keys(matched).length) return false
    setErrors({ ...matched, ...(Object.keys(rest).length ? { form: Object.values(rest).join(' ') } : {}) })
    setErrorStep(draft.step)
    setAttempted(true)
    setFocusTick((t) => t + 1)
    return true
  }

  const save = useOperation(async (operationId) => {
    try {
      await persist(draft, operationId)
    } catch (e) {
      if (showServerFields(e)) return
      throw e
    }
    toast.show('Черновик сохранён — вернуться к нему можно из списка заявок')
  })

  const next = useOperation(async (operationId) => {
    const found = validateStep(draft.step, draft.product, draft.form, draft.documents)
    if (Object.keys(found).length) {
      setErrors(found)
      setErrorStep(draft.step)
      setAttempted(true)
      setFocusTick((t) => t + 1)
      return
    }
    // После прохождения всех шагов повторная правка возвращает к итоговой проверке.
    const step = draft.maxStep >= formSteps.length ? formSteps.length : draft.step + 1
    try {
      await persist({ ...draft, step, maxStep: Math.max(step, draft.maxStep) }, operationId)
    } catch (e) {
      if (showServerFields(e)) return
      throw e
    }
    setDraft((d) => ({ ...d, step, maxStep: Math.max(step, d.maxStep) }))
    navigateStep(step)
    setErrors({})
    setAttempted(false)
  })

  const submit = useOperation(async (operationId) => {
    const found = validateStep(5, draft.product, draft.form, draft.documents)
    if (Object.keys(found).length) {
      setErrors(found)
      setErrorStep(draft.step)
      setAttempted(true)
      setFocusTick((t) => t + 1)
      return
    }
    // Сначала сохраняем введённое (в том числе согласие), затем отправляем.
    await persist(draft, `${operationId}:save`)
    await applicationCommands.submit(initial.id, { expectedVersion: savedVersion.current, operationId: `${operationId}:submit` })
    toast.show('Заявка отправлена. Статус будет обновляться здесь')
    void navigate(`/client/applications/${initial.id}`, { replace: true })
  })

  const changeProduct = useOperation(async (operationId) => {
    await persist(draft, operationId)
    void navigate(`/client/new?draft=${initial.id}`)
  })

  const update = (patch: Partial<ApplicationForm>, ...clear: string[]) => {
    setDraft((d) => ({ ...d, form: { ...d.form, ...patch } }))
    if (clear.length) {
      setErrors((current) => {
        const rest = { ...current }
        for (const key of clear) delete rest[key]
        delete rest.form
        return rest
      })
    }
  }
  // Согласие и «Применить» — явные действия клиента: сохраняем черновик штатно, после чего what-if пересчитывается.
  const saveConsent = useOperation(async (operationId, consent: boolean) => {
    update({ consent }, 'consent')
    await persist({ ...draft, form: { ...draft.form, consent } }, operationId)
  })
  const applyConditions = useOperation(async (operationId, amount: number, term: number) => {
    update({ amount, term }, 'amount', 'term')
    await persist({ ...draft, form: { ...draft.form, amount, term } }, operationId)
  })
  // Несохранённое согласие или условия оставили бы проверку в ожидании: показываем ошибку сохранения с повтором.
  const precheck: WhatIfState = saveConsent.error
    ? { ...whatIf, status: 'error', message: saveConsent.error, retry: () => void saveConsent.run(draft.form.consent) }
    // Применённые сумма и срок уже в форме — повтор сохраняет их же.
    : applyConditions.error && draft.form.amount !== null && draft.form.term !== null
      ? { ...whatIf, status: 'error', message: applyConditions.error, retry: () => void applyConditions.run(draft.form.amount!, draft.form.term!) }
      : whatIf

  const setDocument = (key: DocumentKey, attachment: Attachment | undefined) => {
    setDraft((d) => {
      const documents = { ...d.documents }
      if (attachment) documents[key] = attachment
      else delete documents[key]
      // Значения сохраняем, но больше не ссылаемся на удалённый/заменённый источник.
      const statementChanged = key === 'statement' && (!attachment || attachment.id !== d.documents.statement?.id)
      return { ...d, documents, form: statementChanged ? { ...d.form, fromStatement: {} } : d.form }
    })
    setErrors((current) => {
      const rest = { ...current }
      delete rest[`doc:${key}`]
      return rest
    })
  }

  const goStep = (n: number) => {
    if (n < 1 || n > draft.maxStep) return
    setDraft((d) => ({ ...d, step: n }))
    navigateStep(n)
    setErrors({})
    setAttempted(false)
  }

  // Демо: синтетика компании в поля текущего шага. «Компания» — реестр как по кнопке «Найти»; «Документы» — демо-файлы
  // обычной загрузкой во все пустые слоты; «Проверка» — согласие, сохраняется так же, как отметка вручную.
  const fillDemo = async () => {
    const patch = demoFill(step, demoCompany)
    if (step === 5) return void saveConsent.run(true)
    if (patch) update(patch, ...Object.keys(patch))
    if (step !== 2 && step !== 4) return
    setDemoPending(true)
    try {
      if (step === 2 && patch?.inn) {
        const company = await lookupCompany(patch.inn).catch(() => null)
        if (company) update({ company }, 'company')
      }
      if (step === 4) {
        // Выписка — в формате 1С той же компании, чтобы по ней строился стресс-тест; иначе PDF-образец.
        const statement = demoStatementFile(draft.form.inn || demoCompany.inn)
        await Promise.all(emptyDocumentSlots(product, draft.documents).map(async (key) => {
          const file = (key === 'statement' && statement) || demoDocumentFile(key)
          const saved = await fetchDemoFile(file).then((f) => fileRepository.upload(f)).catch(() => null)
          if (saved) setDocument(key, saved)
        }))
      }
    } finally {
      setDemoPending(false)
    }
  }

  // Переход к первому пустому полю: открываем его шаг и показываем требования шага, фокус — на первое поле с ошибкой.
  const jumpToEmpty = () => {
    const first = completeness.first
    if (!first || first.step > draft.maxStep) return
    goStep(first.step)
    setErrors(validateStep(first.step, draft.product, draft.form, draft.documents))
    setErrorStep(first.step)
    setAttempted(true)
    setFocusTick((t) => t + 1)
  }

  const activeErrors = errorStep === step ? errors : {}
  const stepProps = { applicationId: persisted ? initial.id : undefined, product, form: draft.form, documents: draft.documents, errors: activeErrors, update, setDocument }
  const errorCount = Object.keys(activeErrors).filter((k) => k !== 'formStep' && k !== 'form').length
  const footError = activeErrors.form ?? (attempted && errorStep === step && errorCount > 0 ? (draft.step === 4 ? 'Загрузите обязательные документы' : errorCount === 1 ? 'Исправьте отмеченное поле' : `Исправьте отмеченные поля: ${errorCount}`) : undefined)
  const busy = save.pending || next.pending || submit.pending || changeProduct.pending || saveConsent.pending || applyConditions.pending
  const actionError = save.error ?? next.error ?? submit.error ?? changeProduct.error

  const indicator = savedAt
    ? dirty
      ? `Есть несохранённые изменения · сохранено в ${time(savedAt)}`
      : `Черновик сохранён в ${time(savedAt)}`
    : 'Черновик сохранится при переходе к следующему шагу'

  return (
    <Page>
      <Button view="text" size={40} leftAddons={<ChevronLeftMIcon aria-hidden />} {...link('/client')}>
        Заявки
      </Button>
      <PageHead
        title={product.name}
        subtitle={
          <span className="client-form__sub">
            <span>{persisted ? `Заявка ${initial.number}` : 'Новая заявка'}</span>
            <Button view="secondary" size={32} onClick={() => void changeProduct.run()} loading={changeProduct.pending}>
              Сменить продукт
            </Button>
          </span>
        }
        actions={
          <div className="client-form__tools">
            <Typography.Text view="primary-medium" color="secondary" role="status" className="client-form__saved" data-saved={savedAt && !dirty ? '' : undefined}>
              {indicator}
            </Typography.Text>
          </div>
        }
      />

      <FormTools
        filled={completeness.filled}
        total={completeness.total}
        canJump={!!completeness.first && completeness.first.step <= draft.maxStep}
        onJump={jumpToEmpty}
        demo={{ company: demoCompany.name, pending: demoPending || saveConsent.pending, onFill: () => void fillDemo() }}
      />
      <div className="client-form__layout">
      <nav aria-label="Шаги заявки" className={wideSteps ? 'client-form__steps client-form__steps_vertical' : 'client-form__steps'} ref={stepsRef}>
        <p className="client-form__stepCaption" aria-live="polite">
          <span key={draft.step}>Шаг {draft.step} из {formSteps.length} · {formSteps[draft.step - 1]}</span>
        </p>
        <Steps
          activeStep={draft.step}
          interactive
          ordered
          isMarkCompletedSteps={false}
          fullWidth
          isVerticalAlign={wideSteps}
          checkIsStepDisabled={(n) => n > draft.maxStep}
          // Отметки только у уже открытых шагов: подставленные автоматически данные не делают закрытый шаг «пройденным»,
          // а текущий шаг не помечается предупреждением, пока клиент ничего не отправлял.
          checkIsStepPositive={(n) => n <= draft.maxStep && n !== draft.step && progress[n - 1] === 'complete'}
          checkIsStepWarning={(n) => n <= draft.maxStep && n !== draft.step && progress[n - 1] === 'partial'}
          checkIsStepError={(n) => errorStep === n && Object.keys(errors).length > 0}
          onChange={goStep}
        >
          {formSteps.map((title, i) => (
            <span key={title}>
              <span>{title}</span>
              <span className="sr-only">, {i + 1 > draft.maxStep ? 'пока недоступен' : progressLabel[progress[i]]}</span>
            </span>
          ))}
        </Steps>
      </nav>

          <section className="client-form__card" aria-label="Заполнение заявки">
            {/* Прогресс по шагам (v6): ширина плавно меняется при переходе; смысл дублирует подпись «Шаг N из 5». */}
            <div className="client-form__progress" aria-hidden>
              <span style={{ width: `${(draft.step / formSteps.length) * 100}%` }} />
            </div>
            <div className="client-form__cardBody">
            <p className="client-form__stepNo">Шаг {draft.step} из {formSteps.length}</p>
            <div ref={formRef}>
              {/* key — новое тело шага появляется коротким fade; выходной анимации нет. */}
              <div key={draft.step} className="stack client-form__stepBody">
                {draft.step === 1 && <ParametersStep {...stepProps} />}
                {draft.step === 2 && <CompanyStep {...stepProps} />}
                {draft.step === 3 && <FinanceStep {...stepProps} />}
                {draft.step === 4 && <DocumentsStep {...stepProps} />}
                {draft.step === 5 && (
                  <ReviewStep
                    {...stepProps}
                    goStep={goStep}
                    onConsentChange={(consent) => void saveConsent.run(consent)}
                    consentSaving={saveConsent.pending}
                    precheck={
                      <PrecheckBlock
                        consent={draft.form.consent}
                        state={precheck}
                        applying={applyConditions.pending}
                        onApply={(amount, term) => void applyConditions.run(amount, term)}
                      />
                    }
                  />
                )}
              </div>
            </div>
            {/* На телефоне сводка уходит под форму: компактная строка с теми же цифрами над кнопками. */}
            {draft.step < 5 && quote.payment != null && (
              <p className={`client-form__mobileQuote${quote.pending ? ' client-form__figure_pending' : ''}`} aria-hidden="true">
                Платёж {quote.approx ? '≈ ' : ''}<b className="nowrap">{rub(quote.payment)}</b>/мес
                {(draft.step === 1 || draft.step === 4) && quote.load != null && <> · нагрузка <b>{sharePercent(quote.load)}</b></>}
              </p>
            )}
            {(footError || actionError) && (
              <div className="client-form__footErrors u-enter">
                {footError && <FieldError>{footError}</FieldError>}
                {actionError && <FieldError>{actionError}</FieldError>}
              </div>
            )}
            </div>
            <div className="footbar client-form__foot">
              {draft.step > 1 && (
                <Button view="secondary" size={56} onClick={() => goStep(draft.step - 1)} disabled={busy}>
                  Назад
                </Button>
              )}
              <Button view="text" size={56} onClick={() => void save.run()} loading={save.pending} disabled={busy && !save.pending}>
                Сохранить черновик
              </Button>
              <span className="spacer" />
              {draft.step < 5 ? (
                <Button view="accent" size={56} onClick={() => void next.run()} loading={next.pending} disabled={busy && !next.pending}>
                  {draft.maxStep >= formSteps.length ? 'К проверке' : 'Далее'}
                </Button>
              ) : (
                <Button view="accent" size={56} onClick={() => void submit.run()} loading={submit.pending} disabled={busy && !submit.pending}>
                  {submit.pending ? 'Отправляем…' : 'Отправить заявку'}
                </Button>
              )}
            </div>
            {!persisted && (
              <div className="client-form__note">
                <Hint>Нажмите «Далее» или «Сохранить черновик» — тогда заявка появится в списке.</Hint>
              </div>
            )}
          </section>
          <div className="client-form__aside">
            <SummaryAside product={product} form={draft.form} documents={draft.documents} step={draft.step} whatIf={whatIf} quote={quote} />
          </div>
      </div>
    </Page>
  )
}
