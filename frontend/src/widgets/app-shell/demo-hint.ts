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
        ? `Откройте заявку в ручной проверке (${waiting.length}) — ИИ уже подготовил черновик решения`
        : 'Нет заявок, ждущих решения. Новые заявки клиента появятся здесь'
    }
    return 'Проверьте оценку риска и черновик решения, затем примите решение. Роль — только демонстрация, не авторизация'
  }

  const current = items.find((a) => a.status === 'draft' || isInProgress(a))
  const status = current?.status

  if (pathname === '/client') {
    if (!current) return 'Шаг 1. Клиент видит свои заявки и нажимает «Подать заявку»'
    if (status === 'draft') return 'Черновик сохранён — продолжите заполнение'
    if (isSystemStage(current)) return 'Заявку проверяет система — статус обновится сам'
    if (status === 'manual_review') return 'Заявка у специалиста — переключитесь на «Сотрудник банка»'
    return 'Откройте заявку, чтобы ответить банку'
  }
  if (pathname.includes('/new')) return 'Шаг 2. Выберите продукт: для сценария подходит кредит на оборудование'
  if (pathname.endsWith('/edit')) return 'Шаг 3. Заполните заявку или подставьте тестовые данные'
  if (pathname.endsWith('/accepted')) return 'Подтверждение. Действие видно и в кабинете сотрудника банка'
  if (current && isSystemStage(current)) return 'Идут автоматические проверки — статус обновится сам'
  if (status === 'manual_review') return 'Статус виден клиенту. Переключитесь на «Сотрудник банка», чтобы принять решение'
  if (status === 'need_docs') return 'Дозапрос: загрузите документы и отправьте в банк'
  if (status === 'counter_offer' || status === 'approved') return 'Банк прислал условия — примите их или откажитесь'
  return 'Сценарий пройден. «Сбросить демо-данные» — начать заново'
}
