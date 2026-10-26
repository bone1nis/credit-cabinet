import { queryClient, request } from '@/shared/api'

interface SimulatorResult {
  processed: number
  numbers: string[]
}

const refreshQueue = () => queryClient.invalidateQueries({ queryKey: ['applications'] })

/** Создаёт тестовые заявки через настоящий конвейер backend (только роль сотрудника): так в очереди появляются заявки на ручной проверке. */
export async function generateTestApplications(count = 7): Promise<SimulatorResult> {
  const result = await request<SimulatorResult>('/simulator/generate', { method: 'POST', body: { count } })
  await refreshQueue()
  return result
}

/** Сброс демонстрационных данных; backend отвечает отказом, если сброс выключен конфигурацией. */
export async function resetDemoData(): Promise<void> {
  await request<void>('/demo/reset', { method: 'POST', body: { emptyClient: false } })
  await refreshQueue()
}
