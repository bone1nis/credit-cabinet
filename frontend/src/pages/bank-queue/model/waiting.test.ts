import { expect, it } from 'vitest'
import { waitingHours, waitingLabel, waitingTone } from './waiting'

const now = new Date('2026-10-24T12:00:00Z')
const entry = (at: string, to: string) => ({ at, actor: 'Система', from: null, to, text: '' }) as never

it('считает время с последнего перехода в ручную проверку, а не с подачи', () => {
  const history = [entry('2026-10-22T12:00:00Z', 'submitted'), entry('2026-10-22T13:00:00Z', 'manual_review'),
    entry('2026-10-23T09:00:00Z', 'need_docs'), entry('2026-10-24T06:00:00Z', 'manual_review')]
  expect(waitingHours({ status: 'manual_review', history }, now)).toBe(6)
  expect(waitingHours({ status: 'need_docs', history }, now)).toBeNull()
})

it('границы цвета: до 4 ч обычная, 4–24 ч внимание, больше суток срочно', () => {
  expect(waitingTone(3.9)).toBe('normal')
  expect(waitingTone(4)).toBe('attention')
  expect(waitingTone(24)).toBe('attention')
  expect(waitingTone(24.1)).toBe('negative')
})

it('подпись', () => {
  expect(waitingLabel(0.4)).toBe('ждёт 24 мин')
  expect(waitingLabel(5.7)).toBe('ждёт 5 ч')
  expect(waitingLabel(51)).toBe('ждёт 2 дн. 3 ч')
  expect(waitingLabel(48)).toBe('ждёт 2 дн.')
})
