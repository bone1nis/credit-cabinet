import type { DocumentKey } from '../model/types'

/** Тестовые файлы из `demo-documents` (копии в `public/demo-files`): настоящие файлы, которые загружаются обычным путём. */
interface DemoFile {
  path: string
  name: string
}

const documents: Record<DocumentKey, DemoFile> = {
  invoice: { path: '/demo-files/invoice-equipment.pdf', name: 'Счёт_на_оборудование.pdf' },
  statement: { path: '/demo-files/statement.pdf', name: 'Выписка_по_счёту.pdf' },
  reports: { path: '/demo-files/reports.pdf', name: 'Бухгалтерская_отчётность.pdf' },
  lease: { path: '/demo-files/lease.pdf', name: 'Договор_аренды.pdf' },
  osv: { path: '/demo-files/osv.pdf', name: 'Оборотно-сальдовая_ведомость.pdf' },
}

const statements1c: Record<string, string> = {
  '7701234567': 'Выписка_1С_Пекарня_Восход.txt',
  '7715432109': 'Выписка_1С_Грин_Логистик.txt',
  '6658123450': 'Выписка_1С_ТехСнаб.txt',
  '7725987650': 'Выписка_1С_Старт_Плюс.txt',
}

export const demoDocumentFile = (key: DocumentKey): DemoFile => documents[key]

/** Выписка 1С есть только у синтетических компаний; для другого ИНН — undefined. */
export const demoStatementFile = (inn: string): DemoFile | undefined =>
  statements1c[inn] ? { path: `/demo-files/statement-1c-${inn}.txt`, name: statements1c[inn] } : undefined

const mime = (name: string) => (name.endsWith('.pdf') ? 'application/pdf' : 'text/plain')

/** Скачивает тестовый файл и возвращает его как выбранный пользователем `File`. */
export async function fetchDemoFile(file: DemoFile): Promise<File> {
  const response = await fetch(file.path)
  if (!response.ok) throw new Error('Не удалось получить демо-файл')
  return new File([await response.blob()], file.name, { type: mime(file.name) })
}
