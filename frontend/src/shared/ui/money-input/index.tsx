import { AmountInput } from '@alfalab/core-components-amount-input'
import type { ComponentProps } from 'react'

type AmountProps = ComponentProps<typeof AmountInput>

interface MoneyInputProps
  extends Omit<AmountProps, 'value' | 'onChange' | 'currency' | 'minority' | 'integersOnly' | 'positiveOnly' | 'size'> {
  /** Значение в рублях. */
  value: number | null
  onValueChange: (value: number | null) => void
  size?: 48 | 56 | 64
}

/** Поле суммы в рублях (Core AmountInput хранит копейки). */
export function MoneyInput({ value, onValueChange, size = 56, ...rest }: MoneyInputProps) {
  return (
    <AmountInput
      {...rest}
      size={size}
      block
      currency="RUR"
      minority={100}
      integersOnly
      positiveOnly
      integerLength={12}
      inputMode="numeric"
      aria-invalid={rest.error ? true : undefined}
      value={value === null ? '' : value * 100}
      onChange={(_, payload) => onValueChange(payload.value === null ? null : Math.round(payload.value / 100))}
    />
  )
}
