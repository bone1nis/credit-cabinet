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

/** Сброс демо-данных. null в http-режиме: там сбрасывать нечего. */
export const resetDemoData: ((options?: { emptyClient?: boolean }) => Promise<void>) | null = mock
  ? async (options) => {
      await mock.reset(options)
      await mockFileRepository.clear()
    }
  : null
