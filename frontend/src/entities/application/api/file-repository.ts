import { uuid } from '@/shared/lib'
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

const DB = 'credit-cabinet-files'
const STORE = 'files'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(new Error('Хранилище документов недоступно в этом браузере'))
  })
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = run(tx.objectStore(STORE))
    tx.oncomplete = () => {
      db.close()
      resolve(req.result)
    }
    tx.onerror = tx.onabort = () => {
      db.close()
      reject(new Error('Не удалось сохранить или прочитать документ'))
    }
  })
}

/** Байты файлов хранятся в IndexedDB отдельно от метаданных заявки. */
export const mockFileRepository: FileRepository & { clear(): Promise<void> } = {
  async upload(file) {
    const problem = checkFile(file)
    if (problem) throw new Error(problem)
    const attachment: Attachment = {
      id: uuid(),
      name: file.name,
      size: file.size,
      mimeType: file.type,
      uploadedAt: new Date().toISOString(),
      origin: 'application',
    }
    await withStore('readwrite', (store) => store.put(file, attachment.id))
    return attachment
  },
  async download(attachment) {
    if (attachment.demo) throw new Error('Это демонстрационное имя документа: содержимое не загружалось.')
    const blob = await withStore<Blob | undefined>('readonly', (store) => store.get(attachment.id))
    if (!blob) throw new Error('Документа нет в хранилище этого браузера. Загрузите файл повторно.')
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = attachment.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
  async clear() {
    await withStore('readwrite', (store) => store.clear())
  },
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
