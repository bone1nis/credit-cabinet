import { RadioGroup } from '@alfalab/core-components-radio-group'
import { useRef } from 'react'
import { Radio } from '@alfalab/core-components-radio'
import { Input } from '@alfalab/core-components-input'
import { Slider } from '@alfalab/core-components-slider'
import { Textarea } from '@alfalab/core-components-textarea'
import { Hint, MoneyInput, SectionTitle } from '@/shared/ui'
import type { ProductId } from '@/entities/application'
import { digits, months, rub, rubShort, useAriaPatch } from '@/shared/lib'
import type { StepProps } from '../types'
import './ParametersStep.scss'

function RangeScale({
  label,
  min,
  max,
  step,
  value,
  minText,
  maxText,
  onChange,
}: {
  label: string
  min: number
  max: number
  step: number
  value: number | null
  minText: string
  maxText: string
  onChange: (value: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  // У ручки слайдера Core DS нет пропса для имени: без него скринридер не поймёт, что это за регулятор.
  useAriaPatch(ref, '[role="slider"]', { 'aria-label': label })
  return (
    <div className="client-form__range" role="group" aria-label={label} ref={ref}>
      <Slider
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value ?? min))}
        onChange={({ value: v }) => onChange(Math.round(v))}
      />
      <div className={`row-between client-form__rangeScale`}>
        <span>{minText}</span>
        <span>{maxText}</span>
      </div>
    </div>
  )
}

// Пример описания покупки — под продукт (локально, API не меняется).
const whatExample: Record<ProductId, string> = {
  working: 'Например: закупка муки и упаковки к осеннему сезону',
  equipment: 'Например: ротационная печь и тестомес для второго цеха',
  express: 'Например: срочная оплата поставщику за партию сырья',
}

export function ParametersStep({ product, form, errors, update }: StepProps) {
  return (
    <>
      <div className="stack stack--sm">
        <SectionTitle>Параметры кредита</SectionTitle>
        <Hint>{`Сумма — от ${rub(product.min)} до ${rub(product.max)}, срок — от ${product.termMin} до ${product.termMax} месяцев`}</Hint>
      </div>

      <div className="fgrid">
        <div>
          <MoneyInput
            label="Сумма кредита"
            value={form.amount}
            error={errors.amount}
            onValueChange={(value) => update({ amount: value }, 'amount')}
          />
          <RangeScale
            label="Сумма кредита, ползунок"
            min={product.min}
            max={product.max}
            step={100_000}
            value={form.amount}
            minText={rubShort(product.min)}
            maxText={rubShort(product.max)}
            onChange={(value) => update({ amount: value }, 'amount')}
          />
        </div>
        <div>
          <Input
            block
            size={56}
            label="Срок"
            inputMode="numeric"
            autoComplete="off"
            rightAddons={<span className="muted">мес.</span>}
            value={form.term === null ? '' : String(form.term)}
            error={errors.term}
            aria-invalid={errors.term ? true : undefined}
            onChange={(e) => {
              const digitsOnly = digits(e.target.value).slice(0, 3)
              update({ term: digitsOnly ? Number(digitsOnly) : null }, 'term')
            }}
          />
          <RangeScale
            label="Срок, ползунок"
            min={product.termMin}
            max={product.termMax}
            step={1}
            value={form.term}
            minText={months(product.termMin)}
            maxText={months(product.termMax)}
            onChange={(value) => update({ term: value }, 'term')}
          />
        </div>
      </div>

      <RadioGroup
        label="Цель кредита"
        name="purpose"
        value={form.purpose || null}
        error={errors.purpose}
        onChange={(_, { value }) => update({ purpose: value }, 'purpose')}
      >
        {product.purposes.map((purpose) => (
          <Radio key={purpose} value={purpose} label={purpose} aria-invalid={errors.purpose ? true : undefined} />
        ))}
      </RadioGroup>

      <div className="fgrid">
        <MoneyInput
          label="Стоимость покупки (необязательно)"
          value={form.purchaseCost ?? null}
          error={errors.purchaseCost}
          hint="Вместе с обязательными сопутствующими расходами. Нужна, чтобы показать, какую часть покупки закрывает кредит"
          onValueChange={(value) => update({ purchaseCost: value }, 'purchaseCost')}
        />
        <MoneyInput
          label="Свои средства на эту покупку (необязательно)"
          value={form.ownFunds ?? null}
          error={errors.ownFunds}
          hint="Только то, что вы готовы направить именно на эту покупку"
          onValueChange={(value) => update({ ownFunds: value }, 'ownFunds')}
        />
      </div>

      <Textarea
        block
        minRows={3}
        label={product.whatLabel}
        aria-label={product.whatLabel}
        value={form.what}
        error={errors.what}
        aria-invalid={errors.what ? true : undefined}
        hint={errors.what ? undefined : whatExample[product.id]}
        onChange={(e) => update({ what: e.target.value }, 'what')}
      />
    </>
  )
}
