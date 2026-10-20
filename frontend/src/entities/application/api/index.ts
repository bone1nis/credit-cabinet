import { request } from '@/shared/api'
import { env } from '@/shared/config'
import { httpFileRepository, mockFileRepository } from './file-repository'
import { httpRepository } from './http-repository'
import { createMockRepository } from './mock-repository'
import type { ApplicationRepository, FileRepository } from './repository'

function createStorage() {
  return {
    getItem: (key: string) => localStorage.getItem(key),
    setItem: (key: string, value: string) => localStorage.setItem(key, value),
  }
}

const mock = env.apiMode === 'mock' ? createMockRepository(createStorage()) : null

/** Выбор реализации по VITE_API_MODE. В http-режиме mock не подключается ни при каких ошибках. */
export const applicationRepository: ApplicationRepository = mock ?? httpRepository
export const fileRepository: FileRepository = mock ? mockFileRepository : httpFileRepository

/** Черновик решения для аналитика строит backend; в mock-режиме его нет. */
export const supportsAiDraft = Boolean(applicationRepository.requestAiDraft)

/** Сброс демо-данных: в mock — очистка браузерного хранилища, в http — POST /demo/reset (если разрешён backend). */
export const resetDemoData: (options?: { emptyClient?: boolean }) => Promise<void> = mock
  ? async (options) => {
      await mock.reset(options)
      await mockFileRepository.clear()
    }
  : async (options) => {
      await request('/demo/reset', { method: 'POST', body: { emptyClient: options?.emptyClient ?? false } })
    }
