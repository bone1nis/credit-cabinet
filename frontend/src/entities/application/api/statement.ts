import { request } from '@/shared/api'
import { env } from '@/shared/config'
import type { StatementExtraction } from '../model/statement'
import { demoStatementValues } from './seed'

/** Демо только в mock; в HTTP при сбое извлечения тестовые значения не подставляются. */
export async function extractStatement(fileId: string, signal?: AbortSignal): Promise<StatementExtraction> {
  if (env.apiMode === 'http') return request<StatementExtraction>(`/files/${encodeURIComponent(fileId)}/extract-statement`, { method: 'POST', signal })
  return {
    source: 'demo', model: 'demo-fixture', periodFrom: '2025-10-01', periodTo: '2026-09-30',
    fields: {
      revenue: { value: demoStatementValues.revenue, evidence: 'Демонстрационные данные; содержимое файла не анализировалось', page: null, confidence: null },
      expenses: { value: demoStatementValues.expenses, evidence: 'Демонстрационные данные; содержимое файла не анализировалось', page: null, confidence: null },
      payments: { value: demoStatementValues.payments, evidence: 'Демонстрационные данные; содержимое файла не анализировалось', page: null, confidence: null },
    },
    warnings: ['Демо: распознавание не выполнялось. Эти значения показывают только сценарий проверки.'],
  }
}
