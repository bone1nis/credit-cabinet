import { describe, expect, it } from 'vitest'
import { hintSourceLabel } from './hint-source'

describe('hintSourceLabel', () => {
  it('различает ИИ, ключевые слова и внешний сервис текстом', () => {
    expect(hintSourceLabel('ai')).toMatch(/ИИ/)
    expect(hintSourceLabel('stub')).toMatch(/ключевым словам/)
    expect(hintSourceLabel('ml-services')).toMatch(/внешним сервисом/)
  })
})
