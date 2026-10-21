import { CheckmarkCircleMIcon } from '@alfalab/icons-glyph/CheckmarkCircleMIcon'
import { ClockMIcon } from '@alfalab/icons-glyph/ClockMIcon'
import { documentCatalog, requestedPayment, type ApplicationForm, type Attachment, type DocumentKey, type Product } from '@/entities/application'
import { Caption, Card, DefList, Money, SectionTitle } from '@/shared/ui'
import { months, rub } from '@/shared/lib'

export function SummaryAside({
  product,
  form,
  documents,
  step,
}: {
  product: Product
  form: ApplicationForm
  documents: Partial<Record<DocumentKey, Attachment>>
  /** Демо-данные могут быть подставлены заранее, но этап считается готовым только после перехода к нему. */
  step: number
}) {
  const payment = requestedPayment(form, product.id)
  const needs: { title: string; ok: boolean; optional?: boolean }[] = [
    { title: 'ИНН компании', ok: step >= 2 && !!form.company },
    { title: 'Выручка и расходы за 12 месяцев', ok: step >= 3 && !!form.revenue && form.expenses !== null },
    ...product.documents.map((key) => ({
      title: documentCatalog[key].short,
      ok: step >= 4 && !!documents[key],
      optional: !product.requiredDocuments.includes(key),
    })),
  ]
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
            { label: 'Платёж в месяц', value: payment ? <Money>{rub(payment)}</Money> : '—' },
          ]}
        />
        <Caption>
          Ориентировочный расчёт: аннуитет по ставке {Math.round(product.rate * 100)}% годовых. Ставка демонстрационная — итоговые условия будут в решении банка.
        </Caption>
      </Card>
      <Card aria-label="Что понадобится">
        <SectionTitle>Что понадобится</SectionTitle>
        <ul className="needs">
          {needs.map((n) => (
            <li key={n.title}>
              {n.ok ? <CheckmarkCircleMIcon aria-hidden className="needs__ok" /> : <ClockMIcon aria-hidden />}
              <span className="needs__title">{n.title}</span>
              <span className="muted">{n.ok ? 'Готово' : n.optional ? 'Необязательно' : 'Нужно'}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}
