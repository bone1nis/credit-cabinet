import { request } from '@/shared/api'
import { httpFileRepository } from './file-repository'
import { httpRepository } from './http-repository'

export const applicationRepository = httpRepository
export const fileRepository = httpFileRepository
export const supportsAiDraft = true

/** Сервер выдаёт ID; запись появится при первом сохранении. */
export async function allocateApplicationId(): Promise<string> {
  return (await request<{ id: string }>('/client/application-identity', { method: 'POST' })).id
}
