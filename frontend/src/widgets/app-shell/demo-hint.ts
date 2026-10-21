import { isInProgress, isSystemStage, type Application } from '@/entities/application'

/**
 * Подсказка следующего шага демонстрационного сценария.
 * Для клиента items — его заявки, для банка — очередь.
 */
export function demoHint(role: 'client' | 'bank', pathname: string, items: Application[]) {
  if (role === 'bank') {
    const waiting = items.filter((a) => a.status === 'manual_review')
    if (pathname === '/bank') {
      return waiting.length > 0
        ? `Откройте заявку в ручной проверке (${waiting.length}) — проверьте данные и подготовьте решение`
        : 'Нет заявок, ждущих решения. Новые заявки клиента появятся здесь'
    }
    return 'Проверьте данные и источник оценки риска, затем примите решение. Здесь показана симуляция работы сотрудника'
  }

  const current = items.find((a) => a.status === 'draft' || isInProgress(a))
  const status = current?.status

  if (pathname === '/client') {
    if (!current) return 'Шаг 1. Клиент видит свои заявки и нажимает «Подать заявку»'
    if (status === 'draft') return 'Черновик сохранён — продолжите заполнение'
    if (isSystemStage(current)) return 'Заявку проверяет система — статус обновится сам'
    if (status === 'manual_review') return 'Заявка у специалиста — переключитесь на «Сотрудник банка»'
    if (status === 'signing') return 'Условия приняты — откройте заявку и подтвердите подписание в демо'
    return 'Откройте заявку, чтобы ответить банку'
  }
  if (pathname.includes('/new')) return 'Шаг 2. Выберите продукт: для сценария подходит кредит на оборудование'
  if (pathname.endsWith('/edit')) return 'Шаг 3. Заполните заявку'
  if (pathname.endsWith('/accepted')) return 'Предложение принято — перейдите к заявке для демонстрационного подписания'
  if (current && isSystemStage(current)) return 'Идут автоматические проверки — статус обновится сам'
  if (status === 'manual_review') return 'Статус виден клиенту. Переключитесь на «Сотрудник банка», чтобы принять решение'
  if (status === 'need_docs') return 'Дозапрос: загрузите документы и отправьте в банк'
  if (status === 'counter_offer' || status === 'approved') return 'Банк прислал условия — примите их или откажитесь'
  if (status === 'signing') return 'Подтвердите подписание — выдача кредита имитируется'
  return 'Вернитесь к списку заявок, чтобы начать новую заявку'
}
