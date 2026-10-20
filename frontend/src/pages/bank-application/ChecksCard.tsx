import { CheckmarkCircleMIcon } from '@alfalab/icons-glyph/CheckmarkCircleMIcon'
import { ExclamationCircleMIcon } from '@alfalab/icons-glyph/ExclamationCircleMIcon'
import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import {
  DTI_LIMIT,
  companyAge,
  debtLoad,
  products,
  requestedPayment,
  type Application,
} from '@/entities/application'
import { Caption, Card, Note, SectionTitle } from '@/shared/ui'
import { percent, rub } from '@/shared/lib'

interface Check {
  title: string
  detail: string
  result: string
  tone: 'ok' | 'warn' | 'none'
}

/**
 * Проверки считаются только из данных заявки. Внешние сервисы (ЕГРЮЛ, БКИ, скоринг)
 * в демо не подключены — это прямо сказано в строках, а не изображается как результат.
 */
function buildChecks(a: Application): Check[] {
  const form = a.form
  const product = products[a.product]
  const load = debtLoad(requestedPayment(form, a.product), form)
  const docs = Object.keys(a.documents).length
  const withinLimit = load !== null && load <= DTI_LIMIT
  return [
    {
      title: 'Полнота заявки',
      detail: `Обязательные поля заполнены, документов приложено: ${docs} (нужно по продукту: ${product.documents.length})`,
      result: 'Пройдена',
      tone: 'ok',
    },
    {
      title: 'ЕГРЮЛ',
      detail:
        form.company?.source === 'registry'
          ? `Демо-запись: компания действующая, зарегистрирована ${form.company.registeredAt} (${companyAge(form.company.registeredAt)})`
          : 'Данные введены клиентом вручную, реестр не запрашивался',
      result: form.company?.source === 'registry' ? 'Демо-запись' : 'Не проверялось',
      tone: form.company?.source === 'registry' ? 'ok' : 'none',
    },
    {
      title: 'Стоп-факторы',
      detail: 'Ликвидация, банкротство, просрочка более 90 дней, бизнес моложе 3 месяцев — автоматически в демо не проверяются',
      result: 'Не проверялось',
      tone: 'none',
    },
    {
      title: 'Кредитная история (БКИ)',
      detail: `Бюро не запрашивалось. Со слов клиента: остаток долга ${rub(form.debt ?? 0)}, платежи ${rub(form.payments ?? 0)} в месяц`,
      result: 'Со слов клиента',
      tone: 'none',
    },
    {
      title: 'Соразмерность суммы',
      detail: `Платежи с учётом нового кредита — ${percent(load)} чистого денежного потока при ориентире до ${Math.round(DTI_LIMIT * 100)}%`,
      result: withinLimit ? 'Пройдена' : 'Внимание',
      tone: withinLimit ? 'ok' : 'warn',
    },
    {
      title: 'Оценка риска',
      detail: 'Скоринговая модель не подключена: оценка не рассчитывалась, решение принимает специалист',
      result: 'Ручная проверка',
      tone: 'warn',
    },
  ]
}

export function ChecksCard({ application }: { application: Application }) {
  const checks = buildChecks(application)
  return (
    <>
      <Card aria-label="Результаты проверок">
        <SectionTitle>Результаты проверок</SectionTitle>
        <ul className="checks">
          {checks.map((c) => (
            <li key={c.title}>
              {c.tone === 'ok' && <CheckmarkCircleMIcon aria-hidden className="checks__ok" />}
              {c.tone === 'warn' && <ExclamationCircleMIcon aria-hidden className="checks__warn" />}
              {c.tone === 'none' && <span className="checks__none" aria-hidden />}
              <div className="checks__body">
                <Typography.Text view="primary-medium" weight="medium" tag="div">{c.title}</Typography.Text>
                <Typography.Text view="primary-small" color="secondary">{c.detail}</Typography.Text>
              </div>
              <Typography.Text view="primary-small" weight="medium" className="checks__result">{c.result}</Typography.Text>
            </li>
          ))}
        </ul>
      </Card>
      <Card aria-label="Оценка риска">
        <div className="row-between">
          <SectionTitle>Оценка риска</SectionTitle>
          <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">Не подключено</Status>
        </div>
        <Note title="Скоринг">
          <Typography.Text view="primary-medium" tag="p">
            Скоринговая модель и правила решения появятся с backend и ML. Сейчас оценка не рассчитывается и не имитируется: аналитик принимает решение по данным анкеты и проверкам выше.
          </Typography.Text>
        </Note>
        <Caption>Ориентиры из документации (порог нагрузки 35%, правила исходов) — демонстрационные.</Caption>
      </Card>
    </>
  )
}
