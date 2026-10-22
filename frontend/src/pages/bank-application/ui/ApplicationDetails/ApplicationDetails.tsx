import { Status } from '@alfalab/core-components-status'
import { companyAge, products, type Application } from '@/entities/application'
import { AttachmentList } from '@/features/document-upload'
import { Caption, Card, DefList, SectionTitle } from '@/shared/ui'
import { dateTime, months, rub } from '@/shared/lib'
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
  const bureau = application.enrichment?.creditHistory ?? null
  const asked = application.enrichment !== null && application.enrichment !== undefined
  const claimed = `долг ${money(form.debt)}, платежи ${money(form.payments)} в месяц`
  const differs = bureau !== null && ((form.debt !== null && form.debt !== bureau.totalDebt) || (form.payments !== null && form.payments !== bureau.monthlyPayments))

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
            ? 'Часть показателей подставлена из выписки и подтверждена клиентом.'
            : 'Финансовые показатели введены клиентом вручную.'}
        </Caption>
      </Card>

      <Card aria-label="Данные компании">
        <div className="bank-application__companyGrid">
          <div className="stack">
            <div className="row-wrap">
              <SectionTitle>Компания</SectionTitle>
              {grey(company?.source === 'registry' ? 'Данные ЕГРЮЛ' : 'Введено вручную')}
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
              {grey(bureau ? 'Данные бюро' : asked ? 'Бюро не подтвердило' : 'Со слов клиента')}
            </div>
            <DefList
              variant="single"
              items={
                bureau
                  ? [
                      { label: 'Общий долг', value: money(bureau.totalDebt) },
                      { label: 'Платежи в месяц', value: money(bureau.monthlyPayments) },
                      { label: 'Действующих кредитов', value: String(bureau.activeLoans) },
                      { label: 'Просрочка за 12 месяцев', value: bureau.maxOverdueDays12m ? `до ${bureau.maxOverdueDays12m} дн.` : 'нет' },
                      { label: 'Текущая просрочка', value: bureau.currentOverdueDays ? `${bureau.currentOverdueDays} дн.` : 'нет' },
                      { label: 'Сведения получены', value: dateTime(application.enrichment!.at) },
                      ...(differs ? [{ label: 'Со слов клиента', value: claimed }] : []),
                    ]
                  : [
                      { label: 'Со слов клиента', value: claimed },
                      { label: 'Сведения бюро', value: asked ? 'Не подтверждены' : 'Ещё не запрашивались' },
                    ]
              }
            />
            {differs && <Caption>Данные клиента и бюро расходятся: расчёты нагрузки опираются на цифры анкеты, оценка риска — на данные бюро.</Caption>}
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
