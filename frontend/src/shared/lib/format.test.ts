import { expect, it } from 'vitest'
import { ratePercent, sharePercent } from './format'

it('ставка — до двух знаков с запятой', () => {
  expect(ratePercent(0.205)).toBe('20,5%')
  expect(ratePercent(0.19)).toBe('19%')
  expect(ratePercent(0.1875)).toBe('18,75%')
})

it('доля нагрузки — один знак', () => {
  expect(sharePercent(0.4673)).toBe('46,7%')
  expect(sharePercent(0.35)).toBe('35%')
})
