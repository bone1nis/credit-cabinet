import type { Application } from '@/entities/application'

/** Регистр, ё/е, кавычки и лишние пробелы не влияют на поиск. */
const normalize = (value: string) =>
  value.toLowerCase().replace(/ё/g, 'е').replace(/[«»"'“”„]/g, ' ').replace(/\s+/g, ' ').trim()

/** Поиск по номеру заявки, названию компании, ИНН и ФИО контактного лица; все слова запроса должны найтись. */
export function matchesQuery(app: Pick<Application, 'number' | 'form'>, query: string) {
  const tokens = normalize(query).split(' ').filter(Boolean)
  if (!tokens.length) return true
  const haystack = normalize([app.number, app.form.company?.name ?? '', app.form.inn, app.form.contactName].join(' '))
  return tokens.every((token) => haystack.includes(token))
}
