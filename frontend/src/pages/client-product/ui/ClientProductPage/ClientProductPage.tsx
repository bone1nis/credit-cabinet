import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Input } from '@alfalab/core-components-input'
import { Status } from '@alfalab/core-components-status'
import { Radio } from '@alfalab/core-components-radio'
import { Typography } from '@alfalab/core-components-typography'
import { ChevronLeftMIcon } from '@alfalab/icons-glyph/ChevronLeftMIcon'
import {
  applicationCommands,
  allocateApplicationId,
  documentCatalog,
  HINT_MIN_CONFIDENCE,
  recommendProduct,
  type ProductHint,
  productOrder,
  products,
  useApplication,
  type ProductId,
} from '@/entities/application'
import { useDemoPreset } from '@/entities/demo'
import { ratePercent, rubShort, useOperation } from '@/shared/lib'
import { Card, FieldError, Hint, Note, Page, PageHead, SubTitle, useLinkProps } from '@/shared/ui'
import './ClientProductPage.scss'

export function ClientProductPage() {
  const [params] = useSearchParams()
  const draftId = params.get('draft') ?? undefined
  const navigate = useNavigate()
  const link = useLinkProps()
  const { application: draft } = useApplication(draftId)

  const [picked, setPicked] = useState<ProductId | null>(null)
  const [showError, setShowError] = useState(false)
  const [what, setWhat] = useState('')
  const [hint, setHint] = useState<ProductHint | null>(null)
  const [hintMiss, setHintMiss] = useState(false)
  const demoCompany = useDemoPreset()
  const demoProduct = draft ? null : demoCompany?.product ?? null
  const selected = picked ?? draft?.product ?? null

  const suggest = useOperation(async () => {
    const text = what.trim()
    setHint(null)
    setHintMiss(false)
    if (text.length < 3) throw new Error('Опишите цель в нескольких словах')
    const result = await recommendProduct(text)
    if (result.confidence >= HINT_MIN_CONFIDENCE && products[result.productCode]) setHint(result)
    else setHintMiss(true)
  })
  const hinted = hint?.productCode ?? null

  const change = useOperation(async (operationId, product: ProductId) => {
    if (!draft) {
      if (draftId) throw new Error('Дождитесь загрузки черновика. Если он недоступен, вернитесь к списку заявок.')
      const id = await allocateApplicationId()
      const description = what.trim().slice(0, 300)
      void navigate(`/client/applications/${id}/edit?product=${product}${description ? `&what=${encodeURIComponent(description)}` : ''}`)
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
        subtitle="Выберите один продукт — сменить его можно при заполнении заявки."
      />

      {!draftId && (
        <Card className="client-product__hint">
          <div>
            <SubTitle>Не знаете, какой кредит подходит?</SubTitle>
            <Hint>Необязательно: подскажем продукт по описанию и перенесём его в заявку. Выбор остаётся за вами.</Hint>
          </div>
          <div className="row-wrap">
            <div className="client-product__hintInput">
              <Input
                block
                size={56}
                label="Опишите цель"
                value={what}
                maxLength={300}
                onChange={(e) => setWhat(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void suggest.run()
                }}
              />
            </div>
            <Button view="secondary" size={56} loading={suggest.pending} onClick={() => void suggest.run()}>
              Подобрать продукт
            </Button>
          </div>
          <FieldError>{suggest.error ?? undefined}</FieldError>
          <div role="status">
            {hint && (
              <Note>
                <b>Подходит: {products[hint.productCode].name}.</b> {hint.reason}.{' '}
                Это подсказка, не одобрение.
              </Note>
            )}
            {hintMiss && <Hint>Не удалось определить продукт по описанию — выберите ниже вручную.</Hint>}
          </div>
        </Card>
      )}

      <div className="client-product__grid" role="radiogroup" aria-label="Продукт">
        {productOrder.map((id) => {
          const p = products[id]
          const isSelected = selected === id
          return (
            <div
              key={id}
              className={isSelected ? `client-product__card client-product__selected` : 'client-product__card'}
              data-testid="product-card"
              onClick={() => {
                setPicked(id)
                setShowError(false)
              }}
            >
              <div className={`row-between client-product__top`}>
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
                {demoProduct === id && (
                  <Status view="muted-alt" color="blue" uppercase={false} className="client-product__scenarioTag">
                    Для сценария
                  </Status>
                )}
                {hinted === id && (
                  <Status view="muted-alt" color="green" uppercase={false} className="cabinet-status-green">
                    Подходит под описание
                  </Status>
                )}
              </div>
              <Typography.Text view="primary-medium" color="secondary" className="client-product__for">
                {p.forText}
              </Typography.Text>
              {/* Главное — максимальная сумма крупно; срок, ставка и документы — чипами, а не строками таблицы. */}
              <div className="client-product__headline">
                <span className="client-product__upTo">до</span>
                <b>{rubShort(p.max)}</b>
                <span className="sr-only">Сумма {p.amountText}. Срок {p.termText}. Ставка для расчёта {ratePercent(p.rate)} годовых. Документы: {p.docsText}.</span>
              </div>
              <Typography.Text view="primary-small" color="secondary" aria-hidden>от {rubShort(p.min)}</Typography.Text>
              <ul className="client-product__chips" aria-hidden>
                <li className="client-product__chip client-product__chip_term">{p.termText}</li>
                <li className="client-product__chip client-product__chip_rate">{ratePercent(p.rate)} годовых</li>
              </ul>
              <div className="client-product__docs" aria-hidden>
                <span>Нужно:</span>
                <ul className="client-product__chips">
                  {p.requiredDocuments.map((key) => <li key={key} className="client-product__chip">{documentCatalog[key].short}</li>)}
                </ul>
              </div>
            </div>
          )
        })}
      </div>

      <Hint>Ставки для расчёта; итоговые условия — после проверки.</Hint>
      {showError && <FieldError>Выберите продукт, чтобы продолжить</FieldError>}
      <FieldError>{change.error ?? undefined}</FieldError>
      {/* На телефоне после выбора «Продолжить» закреплена внизу экрана. */}
      <div className={selected ? 'row-wrap client-product__actions client-product__actions_sticky' : 'row-wrap client-product__actions'}>
        <Button view="accent" size={56} loading={change.pending} onClick={next}>
          Продолжить
        </Button>
      </div>
    </Page>
  )
}
