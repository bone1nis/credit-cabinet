import type { ReactNode } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Checkbox } from '@alfalab/core-components-checkbox'
import { documentCatalog } from '@/entities/application'
import { DefList, Hint, SectionTitle, SubTitle } from '@/shared/ui'
import { months, rub } from '@/shared/lib'
import type { StepProps } from '../types'
import './ReviewStep.scss'

export function ReviewStep({ product, form, documents, errors, goStep, precheck, onConsentChange, consentSaving }: StepProps & {
  goStep: (n: number) => void
  /** Блок предварительной проверки над согласием; платёж показывает он (по ответу сервера). */
  precheck: ReactNode
  /** Согласие сохраняется сразу: от него зависит полная предварительная проверка. */
  onConsentChange: (checked: boolean) => void
  consentSaving: boolean
}) {
  const sections = [
    {
      title: 'Параметры кредита',
      step: 1,
      rows: [
        ['Продукт', product.name],
        ['Сумма', form.amount ? rub(form.amount) : '—'],
        ['Срок', form.term ? months(form.term) : '—'],
        ['Цель', form.purpose || '—'],
        [product.whatLabel, form.what || '—'],
        ['Стоимость покупки', form.purchaseCost ? rub(form.purchaseCost) : 'не указана'],
        ['Свои средства на покупку', form.ownFunds ? rub(form.ownFunds) : 'не указаны'],
      ],
    },
    {
      title: 'Компания',
      step: 2,
      rows: [
        ['Компания', form.company?.name || '—'],
        ['ИНН', form.inn || '—'],
        ['Руководитель', form.company?.director || '—'],
        ['ОКВЭД', form.company?.okved || '—'],
        ['Контактное лицо', form.contactName ? `${form.contactName}${form.position ? `, ${form.position.toLowerCase()}` : ''}` : '—'],
        ['Телефон', form.phone || '—'],
      ],
    },
    {
      title: 'Финансы',
      step: 3,
      rows: [
        ['Выручка за 12 месяцев', form.revenue !== null ? rub(form.revenue) : '—'],
        ['Расходы за 12 месяцев', form.expenses !== null ? rub(form.expenses) : '—'],
        ['Долг по кредитам и лизингу', form.debt !== null ? rub(form.debt) : '—'],
        ['Платежи по ним в месяц', form.payments !== null ? rub(form.payments) : '—'],
      ],
    },
    {
      title: 'Документы',
      step: 4,
      rows: product.documents.map((key) => [
        documentCatalog[key].short,
        documents[key]?.name ?? (product.requiredDocuments.includes(key) ? 'Не загружен' : 'Не загружен — необязательно'),
      ]),
    },
  ]

  return (
    <>
      <div className="stack stack--sm">
        <SectionTitle>Проверьте заявку</SectionTitle>
        <Hint>После отправки данные можно будет изменить только по запросу банка.</Hint>
      </div>
      {sections.map((section) => (
        <section key={section.title} className="client-form__review" aria-label={section.title}>
          <div className="row-between">
            <SubTitle>{section.title}</SubTitle>
            <Button view="text" size={40} onClick={() => goStep(section.step)} aria-label={`Изменить: ${section.title}`}>
              Изменить
            </Button>
          </div>
          <DefList items={section.rows.map(([label, value]) => ({ label, value }))} />
        </section>
      ))}
      {precheck}
      <div className="client-form__review">
        <Checkbox
          size={24}
          block
          checked={form.consent}
          error={errors.consent}
          disabled={consentSaving}
          label="Подтверждаю, что данные достоверны, и даю согласие на запрос кредитной истории в бюро кредитных историй"
          onChange={(_, { checked }) => onConsentChange(checked)}
        />
      </div>
    </>
  )
}
