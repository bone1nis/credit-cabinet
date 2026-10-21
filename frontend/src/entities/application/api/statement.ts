import { request } from '@/shared/api'
import type { StatementExtraction } from '../model/statement'

export function extractStatement(fileId: string, signal?: AbortSignal): Promise<StatementExtraction> {
  return request<StatementExtraction>(`/files/${encodeURIComponent(fileId)}/extract-statement`, { method: 'POST', signal })
}
