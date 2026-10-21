import { RadioGroup } from '@alfalab/core-components-radio-group'
import { Radio } from '@alfalab/core-components-radio'
import { Input } from '@alfalab/core-components-input'
import { Slider } from '@alfalab/core-components-slider'
import { Textarea } from '@alfalab/core-components-textarea'
import { Hint, MoneyInput, SectionTitle } from '@/shared/ui'
import { digits, months, rub, rubShort } from '@/shared/lib'
import type { StepProps } from './types'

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
  return (
    <div className="range" role="group" aria-label={label}>
      <Slider
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value ?? min))}
        onChange={({ value: v }) => onChange(Math.round(v))}
      />
      <div className="row-between range__scale">
        <span>{minText}</span>
        <span>{maxText}</span>
      </div>
    </div>
  )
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

      <Textarea
        block
        minRows={3}
        label={product.whatLabel}
        aria-label={product.whatLabel}
        value={form.what}
        error={errors.what}
        aria-invalid={errors.what ? true : undefined}
        hint={errors.what ? undefined : 'Например: ротационная печь и тестомес для второго цеха. Специалисту так проще принять решение'}
        onChange={(e) => update({ what: e.target.value }, 'what')}
      />
    </>
  )
}
