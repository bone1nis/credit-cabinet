import { describe, expect, it } from 'vitest'
import { matchesQuery } from './search'

const app = {
  number: 'КЗ-2026-10482',
  form: { inn: '7701234567', contactName: 'Орлова Мария Ивановна', company: { name: 'ООО «Пекарня Ёлка»' } },
} as Parameters<typeof matchesQuery>[0]

describe('поиск в очереди банка', () => {
  it.each(['10482', 'кз-2026', '7701234', 'орлова', 'мария орлова', 'пекарня', 'ооо "пекарня елка"', '  ПЕКАРНЯ   '])('находит по «%s»', (q) => {
    expect(matchesQuery(app, q)).toBe(true)
  })
  it('пустой запрос не фильтрует, чужое слово не находится', () => {
    expect(matchesQuery(app, '  ')).toBe(true)
    expect(matchesQuery(app, 'петров')).toBe(false)
    expect(matchesQuery(app, 'мария петрова')).toBe(false)
  })
  it('заявка без компании ищется по остальным полям', () => {
    expect(matchesQuery({ ...app, form: { ...app.form, company: null } }, 'орлова')).toBe(true)
  })
})
