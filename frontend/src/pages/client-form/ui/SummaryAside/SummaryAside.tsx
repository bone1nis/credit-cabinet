import { CheckmarkCircleMIcon } from '@alfalab/icons-glyph/CheckmarkCircleMIcon'
import { ClockMIcon } from '@alfalab/icons-glyph/ClockMIcon'
import { MinusCircleMIcon } from '@alfalab/icons-glyph/MinusCircleMIcon'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { debtLoadLimit, documentCatalog, RateBreakdown, requestedPayment, type ApplicationForm, type Attachment, type DocumentKey, type Product } from '@/entities/application'
import { Caption, Card, DefList, Money, SectionTitle } from '@/shared/ui'
import { months, rub } from '@/shared/lib'
import type { WhatIfState } from '../../model/use-what-if'
import './SummaryAside.scss'

export function SummaryAside({
  product,
  form,
  documents,
  step,
  whatIf,
}: {
  product: Product
  form: ApplicationForm
  documents: Partial<Record<DocumentKey, Attachment>>
  step: number
  whatIf: WhatIfState
}) {
  const quote = step === 1 && whatIf.status === 'ready' ? whatIf.result?.pricing ?? null : null
  const rate = quote?.rate ?? product.rate
  const localPayment = form.amount && form.term ? requestedPayment(form, product.id, rate) : null
  const payment = step !== 1 || whatIf.status === 'idle' ? localPayment : whatIf.result?.monthlyPayment
  const load = whatIf.result?.debtLoad
  const high = load !== null && load !== undefined && load > debtLoadLimit
  // Готовность считается по фактическим данным, а не по тому, какой шаг открывался.
  const needs: { title: string; state: 'done' | 'partial' | 'todo'; optional?: boolean }[] = [
    { title: 'ИНН компании', state: form.company ? 'done' : 'todo' },
    {
      title: 'Выручка и расходы за 12 месяцев',
      state: form.revenue && form.expenses !== null ? 'done' : form.revenue || form.expenses !== null ? 'partial' : 'todo',
    },
    ...product.documents.map((key) => ({
      title: documentCatalog[key].short,
      state: documents[key] ? ('done' as const) : ('todo' as const),
      optional: !product.requiredDocuments.includes(key),
    })),
  ]
  const label = { done: 'Готово', partial: 'Заполнено частично' } as const
  return (
    <>
      <Card aria-label="Ваша заявка">
        <SectionTitle>Ваша заявка</SectionTitle>
        <DefList
          variant="rows"
          items={[
            { label: 'Продукт', value: product.name },
            { label: 'Сумма', value: form.amount ? <Money>{rub(form.amount)}</Money> : '—' },
            { label: 'Срок', value: form.term ? months(form.term) : '—' },
            { label: 'Платёж в месяц', value: payment != null ? <Money>{rub(payment)}</Money> : '—' },
            ...(step === 1 ? [{ label: 'Долговая нагрузка', value: <span className={load == null ? undefined : high ? 'cabinet-status-red' : 'cabinet-status-green'}>
              {load == null ? '—' : `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(load * 100)}%`}
            </span> }] : []),
          ]}
        />
        {step === 1 && <div className="client-form__calculation" aria-live="polite" aria-atomic="true">
          {whatIf.status === 'loading' ? <Caption>Рассчитываем платёж и нагрузку…</Caption>
            : whatIf.status === 'error' ? <Plate view="negative" rounded title="Не удалось рассчитать условия"
              buttons={[<Button key="retry" size={32} view="secondary" onClick={whatIf.retry}>Повторить расчёт</Button>]}>{whatIf.message}</Plate>
              : load != null ? <>
                <Plate view={high ? 'negative' : 'positive'} rounded>
                  {high ? 'Высокая нагрузка, банк может изменить условия' : 'В пределах нормы'}
                </Plate>
                <Caption>Оценка нагрузки при пороге {new Intl.NumberFormat('ru-RU').format(debtLoadLimit * 100)}%. Это не одобрение кредита.</Caption>
              </> : <Caption>{whatIf.message ?? 'Недостаточно данных для расчёта нагрузки'}</Caption>}
        </div>}
        {quote && <RateBreakdown rate={quote.rate} baseRate={quote.baseRate} adjustments={quote.adjustments} preliminary={!quote.complete} />}
        <Caption>
          {step === 1 && whatIf.status === 'ready' ? 'Расчёт сервера:' : 'Ориентировочный расчёт:'} аннуитет по ставке {new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(rate * 100)}% годовых. Ставка демонстрационная — итоговые условия будут в решении банка.
        </Caption>
      </Card>
      <Card aria-label="Что понадобится">
        <SectionTitle>Что понадобится</SectionTitle>
        <ul className="client-form__needs">
          {needs.map((n) => (
            <li key={n.title}>
              {n.state === 'done' ? <CheckmarkCircleMIcon aria-hidden className="client-form__needsOk" />
                : n.state === 'partial' ? <MinusCircleMIcon aria-hidden /> : <ClockMIcon aria-hidden />}
              <span className="client-form__needsTitle">{n.title}</span>
              <span className="muted">{n.state === 'todo' ? (n.optional ? 'Необязательно' : 'Нужно') : label[n.state]}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}
