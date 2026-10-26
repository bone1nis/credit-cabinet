/** Текстовая подпись источника подсказки (не только цвет): ИИ, ключевые слова backend или иной сервис. */
export function hintSourceLabel(source: string): string {
  if (source === 'ai') return 'Подобрано ИИ-помощником по вашему описанию'
  if (source === 'stub') return 'Подобрано по ключевым словам в описании'
  return 'Подобрано внешним сервисом подбора'
}
