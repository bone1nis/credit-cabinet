import { request } from '@/shared/api'
import type { Attachment } from '../model/types'
import type { FileRepository } from './repository'

export const MAX_FILE_SIZE = 20 * 1024 * 1024
export const ACCEPTED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png']

/** Проверка файла до загрузки. Возвращает текст ошибки или null. */
export function checkFile(file: Pick<File, 'name' | 'size'>): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!ACCEPTED_EXTENSIONS.includes(ext))
    return `Ошибка загрузки: формат ${ext ? ext.toUpperCase() : 'файла'} не поддерживается. Сохраните файл в PDF, JPG или PNG`
  if (file.size === 0) return 'Файл пустой. Выберите другой файл'
  if (file.size > MAX_FILE_SIZE) return 'Файл больше 20 МБ. Сожмите его или выберите другой'
  return null
}

export const httpFileRepository: FileRepository = {
  async upload(file) {
    const problem = checkFile(file)
    if (problem) throw new Error(problem)
    const body = new FormData()
    body.append('file', file)
    return request<Attachment>('/files', { method: 'POST', body })
  },
  async download(attachment) {
    if (attachment.demo) throw new Error('Это демонстрационное имя документа: содержимое не загружалось.')
    const { url } = await request<{ url: string }>(`/files/${encodeURIComponent(attachment.id)}/download-url`)
    window.open(url, '_blank', 'noopener')
  },
}
