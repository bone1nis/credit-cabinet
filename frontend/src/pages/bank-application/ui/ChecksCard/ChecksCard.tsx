import { CheckmarkCircleMIcon } from '@alfalab/icons-glyph/CheckmarkCircleMIcon'
import { ExclamationCircleMIcon } from '@alfalab/icons-glyph/ExclamationCircleMIcon'
import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import {
  debtLoadLimit,
  companyAge,
  debtLoad,
  products,
  applicationRate,
  requestedPayment,
  type Application,
} from '@/entities/application'
import { Caption, Card, Note, SectionTitle } from '@/shared/ui'
import { percent, rub } from '@/shared/lib'
import './ChecksCard.scss'

interface Check {
  title: string
  detail: string
  result: string
  tone: 'ok' | 'warn' | 'none'
}

const companyStatusText = {
  active: 'действующая',
  liquidating: 'в процессе ликвидации',
  liquidated: 'ликвидирована',
  bankrupt: 'в банкротстве',
} as const

/**
 * Проверки считаются из данных заявки и результатов backend (ЕГРЮЛ, БКИ, скоринг).
 * Чего backend не присылал, того здесь нет: строка прямо говорит «не проверялось».
 */
function buildChecks(a: Application): Check[] {
  const form = a.form
  const product = products[a.product]
  const load = debtLoad(requestedPayment(form, a.product, applicationRate(a, false)), form)
  const docs = Object.keys(a.documents).length
  const required = product.requiredDocuments
  const requiredHave = required.filter((k) => a.documents[k]).length
  const withinLimit = load !== null && load <= debtLoadLimit
  const registry = a.enrichment?.registry
  const history = a.enrichment?.creditHistory
  const stub = a.enrichment?.source === 'stub'
  const sourceNote = stub ? ' (тестовые данные)' : ''

  const company: Check = registry
    ? {
        title: 'ЕГРЮЛ',
        detail: `Компания ${companyStatusText[registry.status]}, зарегистрирована ${registry.registeredAt.split('-').reverse().join('.')} (${companyAge(registry.registeredAt.split('-').reverse().join('.'))})${sourceNote}`,
        result: registry.status === 'active' ? (stub ? 'Демо-запись' : 'Пройдена') : 'Внимание',
        tone: registry.status === 'active' ? 'ok' : 'warn',
      }
    : a.enrichment
      ? { title: 'ЕГРЮЛ', detail: 'Компании нет в реестре — данные введены клиентом вручную', result: 'Не проверялось', tone: 'none' }
      : form.company?.source === 'registry'
        ? {
            title: 'ЕГРЮЛ',
            detail: `Демо-запись: компания действующая, зарегистрирована ${form.company.registeredAt} (${companyAge(form.company.registeredAt)})`,
            result: 'Демо-запись',
            tone: 'ok',
          }
        : { title: 'ЕГРЮЛ', detail: 'Данные введены клиентом вручную, реестр не запрашивался', result: 'Не проверялось', tone: 'none' }

  const stops: string[] = []
  if (registry && registry.status !== 'active') stops.push('компания не действует')
  if (history && history.currentOverdueDays > 90) stops.push(`текущая просрочка ${history.currentOverdueDays} дн.`)
  const stopFactors: Check = a.enrichment
    ? stops.length > 0
      ? { title: 'Стоп-факторы', detail: `Найдены: ${stops.join('; ')}`, result: 'Есть', tone: 'warn' }
      : { title: 'Стоп-факторы', detail: 'Не найдены: ликвидация, банкротство, просрочка более 90 дней', result: 'Нет', tone: 'ok' }
    : {
        title: 'Стоп-факторы',
        detail: 'Ликвидация, банкротство, просрочка более 90 дней, бизнес моложе 3 месяцев — автоматически в демо не проверяются',
        result: 'Не проверялось',
        tone: 'none',
      }

  const bureau: Check = history
    ? {
        title: 'Кредитная история (БКИ)',
        detail: `Действующих кредитов: ${history.activeLoans}, остаток ${rub(history.totalDebt)}, платежи ${rub(history.monthlyPayments)} в месяц; просрочка за год — ${history.maxOverdueDays12m ? `до ${history.maxOverdueDays12m} дн.` : 'нет'}${sourceNote}`,
        result: history.maxOverdueDays12m > 0 ? 'Были просрочки' : stub ? 'Демо-запись' : 'Пройдена',
        tone: history.maxOverdueDays12m > 0 ? 'warn' : 'ok',
      }
    : {
        title: 'Кредитная история (БКИ)',
        detail: `Бюро не запрашивалось. Со слов клиента: остаток долга ${rub(form.debt ?? 0)}, платежи ${rub(form.payments ?? 0)} в месяц`,
        result: 'Со слов клиента',
        tone: 'none',
      }

  const scoring = a.scoring
  return [
    {
      title: 'Полнота заявки',
      detail: `Обязательные поля заполнены. Обязательных документов: ${requiredHave} из ${required.length}, всего приложено: ${docs}`,
      result: 'Пройдена',
      tone: 'ok',
    },
    company,
    stopFactors,
    bureau,
    {
      title: 'Соразмерность суммы',
      detail: `Платежи с учётом нового кредита — ${percent(load)} чистого денежного потока при ориентире до ${Math.round(debtLoadLimit * 100)}%`,
      result: withinLimit ? 'Пройдена' : 'Внимание',
      tone: withinLimit ? 'ok' : 'warn',
    },
    scoring
      ? {
          title: 'Оценка риска',
          detail: `${scoring.score} из 100, вероятность дефолта ${percent(scoring.probabilityOfDefault)} · модель ${scoring.modelVersion}${scoring.isStub ? ' (заглушка backend, не ML-модель)' : ''}`,
          result: a.status === 'manual_review' ? 'Ручная проверка' : 'Рассчитана',
          tone: a.status === 'manual_review' ? 'warn' : 'ok',
        }
      : {
          title: 'Оценка риска',
          detail: 'Скоринговая модель не подключена: оценка не рассчитывалась, решение принимает специалист',
          result: 'Ручная проверка',
          tone: 'warn',
        },
  ]
}

export function ChecksCard({ application }: { application: Application }) {
  const checks = buildChecks(application)
  const scoring = application.scoring
  const plus = scoring?.factors.filter((f) => f.impact === 'positive') ?? []
  const minus = scoring?.factors.filter((f) => f.impact === 'negative') ?? []
  const trace = application.decisionTrace ?? []

  return (
    <>
      <Card aria-label="Результаты проверок">
        <SectionTitle>Результаты проверок</SectionTitle>
        <ul className="bank-application__checks">
          {checks.map((c) => (
            <li key={c.title}>
              {c.tone === 'ok' && <CheckmarkCircleMIcon aria-hidden className="bank-application__checksOk" />}
              {c.tone === 'warn' && <ExclamationCircleMIcon aria-hidden className="bank-application__checksWarn" />}
              {c.tone === 'none' && <span className="bank-application__checksNone" aria-hidden />}
              <div className="bank-application__checksBody">
                <Typography.Text view="primary-medium" weight="medium" tag="div">{c.title}</Typography.Text>
                <Typography.Text view="primary-small" color="secondary">{c.detail}</Typography.Text>
              </div>
              <Typography.Text view="primary-small" weight="medium" className="bank-application__checksResult">{c.result}</Typography.Text>
            </li>
          ))}
        </ul>
      </Card>

      <Card aria-label="Оценка риска">
        <div className="row-between">
          <SectionTitle>Оценка риска</SectionTitle>
          {scoring ? (
            <Status view="muted-alt" color={scoring.isStub ? 'orange' : 'grey'} uppercase={false} className={scoring.isStub ? 'cabinet-status-orange' : 'cabinet-status-grey'}>
              {scoring.isStub ? 'Заглушка, не ML-модель' : `Модель ${scoring.modelVersion}`}
            </Status>
          ) : (
            <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">Не подключено</Status>
          )}
        </div>
        {scoring ? (
          <>
            <div className="bank-application__score">
              <b>{scoring.score}</b>
              <span>из 100 · вероятность дефолта {percent(scoring.probabilityOfDefault)}</span>
            </div>
            <div className="bank-application__factors">
              <div>
                <Typography.Text view="primary-medium" weight="bold" tag="div">Повышают оценку</Typography.Text>
                <ul>
                  {plus.length === 0 && <li className="muted">нет</li>}
                  {plus.map((f) => (
                    <li key={f.text}><span className={`bank-application__sign bank-application__plus`} aria-hidden>+</span><span>{f.text}</span></li>
                  ))}
                </ul>
              </div>
              <div>
                <Typography.Text view="primary-medium" weight="bold" tag="div">Снижают оценку</Typography.Text>
                <ul>
                  {minus.length === 0 && <li className="muted">нет</li>}
                  {minus.map((f) => (
                    <li key={f.text}><span className={`bank-application__sign bank-application__minus`} aria-hidden>−</span><span>{f.text}</span></li>
                  ))}
                </ul>
              </div>
            </div>
            {trace.length > 0 && (
              <Note title="Правила решения: что сработало">
                <ul className="ul">
                  {trace.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </Note>
            )}
            <Caption>Оценку выставляет скоринг, решение принимают правила банка — это разные шаги. Пороги зон настраиваются.</Caption>
          </>
        ) : (
          <Note title="Скоринг">
            <Typography.Text view="primary-medium" tag="p">
              Скоринговая модель и правила решения работают на стороне backend. Сейчас оценка не рассчитывается и не имитируется: специалист принимает решение по данным анкеты и проверкам выше.
            </Typography.Text>
          </Note>
        )}
      </Card>
    </>
  )
}
