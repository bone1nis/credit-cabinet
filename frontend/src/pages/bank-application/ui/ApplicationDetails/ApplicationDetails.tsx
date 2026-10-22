import { Status } from '@alfalab/core-components-status'
import { companyAge, products, type Application } from '@/entities/application'
import { AttachmentList } from '@/features/document-upload'
import { Caption, Card, DefList, SectionTitle } from '@/shared/ui'
import { months, rub } from '@/shared/lib'
import './ApplicationDetails.scss'

const grey = (label: string) => (
  <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">
    {label}
  </Status>
)

export function ApplicationDetails({ application }: { application: Application }) {
  const form = application.form
  const product = products[application.product]
  const company = form.company
  const money = (v: number | null) => (v === null ? '—' : rub(v))

  return (
    <>
      <Card aria-label="Анкета клиента">
        <SectionTitle>Анкета клиента</SectionTitle>
        <DefList
          items={[
            { label: 'Продукт', value: product.name },
            { label: 'Сумма и срок', value: `${money(form.amount)} на ${form.term ? months(form.term) : '—'}` },
            { label: 'Цель', value: form.purpose || '—' },
            { label: product.whatLabel, value: form.what || '—' },
            { label: 'Стоимость покупки', value: money(form.purchaseCost ?? null) },
            { label: 'Свои средства на покупку', value: money(form.ownFunds ?? null) },
            { label: 'Выручка за 12 месяцев', value: money(form.revenue) },
            { label: 'Расходы за 12 месяцев', value: money(form.expenses) },
            { label: 'Долг по кредитам и лизингу', value: money(form.debt) },
            { label: 'Платежи по ним в месяц', value: money(form.payments) },
            { label: 'Контактное лицо', value: form.contactName ? `${form.contactName}, ${form.position.toLowerCase()}` : '—' },
            { label: 'Телефон', value: form.phone || '—' },
          ]}
        />
        <Caption>
          {Object.keys(form.fromStatement).length
            ? 'Часть показателей подставлена из выписки (демонстрационные значения) и подтверждена клиентом.'
            : 'Финансовые показатели введены клиентом вручную.'}
        </Caption>
      </Card>

      <Card aria-label="Данные компании">
        <div className="bank-application__companyGrid">
          <div className="stack">
            <div className="row-wrap">
              <SectionTitle>Компания</SectionTitle>
              {grey(company?.source === 'registry' ? 'ЕГРЮЛ · демо-запись' : 'Введено вручную')}
            </div>
            <DefList
              variant="single"
              items={[
                { label: 'Название', value: company?.name ?? '—' },
                { label: 'ИНН', value: form.inn || '—' },
                { label: 'Регистрация', value: company?.registeredAt ? `${company.registeredAt} · ${companyAge(company.registeredAt)}` : '—' },
                { label: 'Руководитель', value: company?.director ?? '—' },
                { label: 'ОКВЭД', value: company?.okved ?? '—' },
                { label: 'Адрес', value: company?.address ?? '—' },
              ]}
            />
          </div>
          <div className="stack">
            <div className="row-wrap">
              <SectionTitle>Кредитная история</SectionTitle>
              {grey('Со слов клиента')}
            </div>
            <DefList
              variant="single"
              items={[
                { label: 'Общий долг', value: money(form.debt) },
                { label: 'Платежи в месяц', value: money(form.payments) },
                { label: 'Запрос в БКИ', value: 'Не выполнялся (демо)' },
              ]}
            />
          </div>
        </div>
      </Card>

      <Card aria-label="Документы">
        <SectionTitle>Документы</SectionTitle>
        <AttachmentList documents={application.documents} />
      </Card>
    </>
  )
}
