import { CheckmarkCircleMIcon } from '@alfalab/icons-glyph/CheckmarkCircleMIcon'
import { ClockMIcon } from '@alfalab/icons-glyph/ClockMIcon'
import { MinusCircleMIcon } from '@alfalab/icons-glyph/MinusCircleMIcon'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { debtLoadLimit, documentCatalog, RateBreakdown, type ApplicationForm, type Attachment, type DocumentKey, type Product } from '@/entities/application'
import { Caption, Card, DefList, Money, SectionTitle } from '@/shared/ui'
import { months, ratePercent, rub, sharePercent as loadPercent } from '@/shared/lib'
import type { ShownQuote } from '../../model/shown-quote'
import type { WhatIfState } from '../../model/use-what-if'
import './SummaryAside.scss'


export function SummaryAside({
  product,
  form,
  documents,
  step,
  whatIf,
  quote,
}: {
  product: Product
  form: ApplicationForm
  documents: Partial<Record<DocumentKey, Attachment>>
  step: number
  whatIf: WhatIfState
  quote: ShownQuote
}) {
  // Серверный расчёт: шаг 1 (слайдеры) и шаг 4 (финансы уже сохранены). На шаге 5 цифры — в блоке «Предварительная проверка».
  const calculated = step === 1 || step === 4
  const review = step === 5
  const breakdown = step === 1 && whatIf.status === 'ready' ? whatIf.result?.pricing ?? null : null
  const financesKnown = form.revenue !== null && form.expenses !== null && form.payments !== null
  const load = calculated ? quote.load : null
  const high = load !== null && load > debtLoadLimit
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
  const dim = quote.pending ? 'client-form__figure client-form__figure_pending' : 'client-form__figure'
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
            ...(review ? [] : [{ label: 'Платёж в месяц', value: <span className={dim}>
              {quote.payment != null ? <Money>{`${quote.approx ? '≈ ' : ''}${rub(quote.payment)}`}</Money> : '—'}
            </span> }]),
            ...(calculated ? [{ label: 'Долговая нагрузка', value: <span className={[dim, load == null ? '' : high ? 'cabinet-status-red' : 'cabinet-status-green'].join(' ')}>
              {load == null ? '—' : loadPercent(load)}
            </span> }] : []),
          ]}
        />
        {calculated && <div className="client-form__calculation">
          <span className="sr-only" aria-live="polite">{quote.pending ? 'Рассчитываем платёж и нагрузку…' : ''}</span>
          <div className="client-form__loadStatus" aria-live="polite" aria-atomic="true">
            {whatIf.status === 'error' ? <Plate view="negative" rounded title="Не удалось рассчитать условия"
              buttons={[<Button key="retry" size={32} view="secondary" onClick={whatIf.retry}>Повторить расчёт</Button>]}>{whatIf.message}</Plate>
              : load != null ? <div key={high ? 'high' : 'ok'} className={`u-enter ${dim}`}>
                <Plate view={high ? 'negative' : 'positive'} rounded>
                  {high ? 'Высокая нагрузка, банк может изменить условия' : 'В пределах нормы'}
                </Plate>
              </div>
              : whatIf.status === 'loading' ? null
                : <Caption>{whatIf.message ?? (financesKnown ? 'Недостаточно данных для расчёта нагрузки' : 'Нагрузку покажем после раздела «Финансы»')}</Caption>}
          </div>
        </div>}
        {breakdown && <RateBreakdown rate={breakdown.rate} baseRate={breakdown.baseRate} adjustments={breakdown.adjustments} preliminary={!breakdown.complete} />}
        {!review && <Caption>
          {breakdown ? 'Предварительный расчёт' : `Предварительный расчёт по ставке ${ratePercent(quote.rate)} годовых`}
          {calculated ? ` при пороге нагрузки ${loadPercent(debtLoadLimit)}` : ''} — не одобрение кредита. Итоговые условия — после проверки банком.
        </Caption>}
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
