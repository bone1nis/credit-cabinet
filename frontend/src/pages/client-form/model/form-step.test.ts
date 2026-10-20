import { expect, it } from 'vitest'
import { resolveFormStep } from './form-step'

it('ссылка без шага и некорректный query восстанавливают сохранённый шаг', () => {
  for (const raw of [null, '', '0', '6', '-1', '3.5', 'hello', '05']) expect(resolveFormStep(raw, 3, 4)).toBe(3)
})
it('URL позволяет открыть пройденный шаг, но не перепрыгнуть сохранённый прогресс', () => {
  expect(resolveFormStep('2', 4, 4)).toBe(2)
  expect(resolveFormStep('5', 1, 1)).toBe(1)
  expect(resolveFormStep('5', 3, 3)).toBe(3)
  expect(resolveFormStep('5', 1, 5)).toBe(5)
})
