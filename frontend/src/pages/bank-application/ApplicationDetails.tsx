import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import { DocumentMIcon } from '@alfalab/icons-glyph/DocumentMIcon'
import {
  companyAge,
  documentCatalog,
  fileRepository,
  products,
  type Application,
  type Attachment,
  type DocumentKey,
} from '@/entities/application'
import { Caption, Card, DefList, FieldError, SectionTitle } from '@/shared/ui'
import { fileSize, months, rub } from '@/shared/lib'

const grey = (label: string) => (
  <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">
    {label}
  </Status>
)

export function ApplicationDetails({ application }: { application: Application }) {
  const form = application.form
  const product = products[application.product]
  const company = form.company
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const money = (v: number | null) => (v === null ? '—' : rub(v))

  async function download(file: Attachment) {
    setDownloadError(null)
    try {
      await fileRepository.download(file)
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : 'Не удалось скачать файл')
    }
  }

  const documents = (Object.entries(application.documents) as [DocumentKey, Attachment][]).filter(([, f]) => f)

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
        <div className="company-grid">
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
        {documents.length === 0 && <Typography.Text view="primary-medium" color="secondary">Документы не приложены.</Typography.Text>}
        <ul className="docs-list">
          {documents.map(([key, file]) => (
            <li key={key}>
              <DocumentMIcon aria-hidden />
              <div className="docs-list__body">
                <Typography.Text view="primary-medium" weight="medium" tag="div">{documentCatalog[key].short}</Typography.Text>
                <Typography.Text view="primary-small" color="secondary">
                  {file.name} · {fileSize(file.size)}
                  {file.demo ? ' · демонстрационное имя' : ''}
                </Typography.Text>
              </div>
              <Typography.Text view="primary-small" color="secondary">
                {file.origin === 'requested' ? 'Дозагружен по запросу' : 'Загружен с заявкой'}
              </Typography.Text>
              <Button view="text" size={40} onClick={() => void download(file)} aria-label={`Скачать: ${file.name}`}>
                Скачать
              </Button>
            </li>
          ))}
        </ul>
        <FieldError>{downloadError ?? undefined}</FieldError>
      </Card>
    </>
  )
}
