import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Radio } from '@alfalab/core-components-radio'
import { Status } from '@alfalab/core-components-status'
import { Tag } from '@alfalab/core-components-tag'
import { Typography } from '@alfalab/core-components-typography'
import { ChevronLeftMIcon } from '@alfalab/icons-glyph/ChevronLeftMIcon'
import {
  applicationCommands,
  allocateApplicationId,
  goals,
  productOrder,
  products,
  useApplication,
  type ProductId,
} from '@/entities/application'
import { useOperation } from '@/shared/lib'
import { Card, FieldError, Hint, Page, PageHead, SubTitle, useLinkProps } from '@/shared/ui'
import './client-product.css'

export function ClientProductPage() {
  const [params] = useSearchParams()
  const draftId = params.get('draft') ?? undefined
  const navigate = useNavigate()
  const link = useLinkProps()
  const { application: draft } = useApplication(draftId)

  const [goal, setGoal] = useState<ProductId | null>(null)
  const [picked, setPicked] = useState<ProductId | null>(null)
  const [showError, setShowError] = useState(false)
  const selected = picked ?? draft?.product ?? null

  const change = useOperation(async (operationId, product: ProductId) => {
    if (!draft) {
      if (draftId) throw new Error('Дождитесь загрузки черновика. Если он недоступен, вернитесь к списку заявок.')
      const id = await allocateApplicationId()
      void navigate(`/client/applications/${id}/edit?product=${product}`)
      return
    }
    if (draft.product !== product) {
      await applicationCommands.saveDraft(
        draft.id,
        { product, form: draft.form, documents: draft.documents, step: draft.step, maxStep: draft.maxStep },
        { expectedVersion: draft.version, operationId },
      )
    }
    void navigate(`/client/applications/${draft.id}/edit`)
  })

  function next() {
    if (!selected) {
      setShowError(true)
      return
    }
    void change.run(selected)
  }

  return (
    <Page>
      <Button view="text" size={40} leftAddons={<ChevronLeftMIcon aria-hidden />} {...link(draftId ? `/client/applications/${draftId}/edit` : '/client')}>
        {draftId ? 'К заявке' : 'Заявки'}
      </Button>
      <PageHead
        title="Выберите кредит"
        subtitle="Условия получены от банка. В прототипе используются демонстрационные тарифы."
      />

      <Card className="product__goals">
        <div>
          <SubTitle>На что нужны деньги?</SubTitle>
          <Hint>Подскажем подходящий продукт. Можно сразу выбрать его ниже.</Hint>
        </div>
        <div className="product__chips" role="group" aria-label="Цель">
          {goals.map((g) => (
            <Tag key={g.productId} size={40} shape="rounded" checked={goal === g.productId} onClick={() => setGoal(goal === g.productId ? null : g.productId)} aria-pressed={goal === g.productId}>
              {g.label}
            </Tag>
          ))}
        </div>
      </Card>

      <div className="product__grid" role="radiogroup" aria-label="Продукт">
        {productOrder.map((id) => {
          const p = products[id]
          const isSelected = selected === id
          return (
            <div
              key={id}
              className={`product__card${isSelected ? ' product__card--selected' : ''}`}
              onClick={() => {
                setPicked(id)
                setShowError(false)
              }}
            >
              <div className="row-between product__top">
                <Radio
                  name="product"
                  size={24}
                  checked={isSelected}
                  onChange={() => {
                    setPicked(id)
                    setShowError(false)
                  }}
                  label={
                    <Typography.Text view="primary-large" weight="bold">
                      {p.name}
                    </Typography.Text>
                  }
                />
                {goal === id && (
                  <Status view="muted-alt" color="green" uppercase={false} className="cabinet-status-green">
                    Подходит под цель
                  </Status>
                )}
              </div>
              <Typography.Text view="primary-medium" color="secondary" className="product__for">
                {p.forText}
              </Typography.Text>
              <dl className="product__dl">
                {[
                  ['Сумма', p.amountText],
                  ['Срок', p.termText],
                  ['Ставка для расчёта', `${Math.round(p.rate * 100)}% годовых`],
                  ['Документы', p.docsText],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <Hint>{p.note}</Hint>
              <span className={`product__pick${isSelected ? ' product__pick--on' : ''}`} aria-hidden>
                {isSelected ? 'Выбрано' : 'Выбрать'}
              </span>
            </div>
          )
        })}
      </div>

      {showError && <FieldError>Выберите продукт, чтобы продолжить</FieldError>}
      <FieldError>{change.error ?? undefined}</FieldError>
      <div className="row-wrap product__actions">
        <Button view="accent" size={56} loading={change.pending} onClick={next}>
          Продолжить
        </Button>
        <Typography.Text view="primary-medium" color="secondary">
          {selected ? `Выбрано: ${products[selected].name}` : 'Продукт можно будет сменить при заполнении'}
        </Typography.Text>
      </div>
    </Page>
  )
}
