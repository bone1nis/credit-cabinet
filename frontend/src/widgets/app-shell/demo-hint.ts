import { isInProgress, type Application } from '@/entities/application'

/** Подсказка следующего шага демонстрационного сценария. */
export function demoHint(role: 'client' | 'bank', pathname: string, clientApps: Application[]) {
  const current = clientApps.find((a) => a.status === 'draft' || isInProgress(a))
  const status = current?.status

  if (role === 'bank') {
    if (!current || status === 'draft') return 'Заявка клиента ещё не отправлена — её нет в очереди. Роль — только демонстрация, не авторизация'
    if (pathname === '/bank') return status === 'manual_review' ? 'Откройте заявку ООО «Пекарня Восход»' : 'Изменения видны клиенту — переключитесь на «Клиент»'
    return status === 'manual_review'
      ? 'Примите решение: другие условия, дозапрос, одобрение или отказ'
      : 'Готово — переключитесь на «Клиент», чтобы увидеть результат'
  }

  if (pathname === '/client') {
    if (!current) return 'Шаг 1. Клиент видит свои заявки и нажимает «Подать заявку»'
    if (status === 'draft') return 'Черновик сохранён — продолжите заполнение'
    if (status === 'manual_review') return 'Заявка у специалиста — переключитесь на «Сотрудник банка»'
    return 'Откройте заявку, чтобы ответить банку'
  }
  if (pathname.includes('/new')) return 'Шаг 2. Выберите продукт: для сценария подходит кредит на оборудование'
  if (pathname.endsWith('/edit')) return 'Шаг 3. Заполните заявку или подставьте тестовые данные'
  if (pathname.endsWith('/accepted')) return 'Подтверждение. Действие видно и в кабинете сотрудника банка'
  if (status === 'manual_review') return 'Статус виден клиенту. Переключитесь на «Сотрудник банка», чтобы принять решение'
  if (status === 'need_docs') return 'Дозапрос: загрузите документы и отправьте в банк'
  if (status === 'counter_offer' || status === 'approved') return 'Банк прислал условия — примите их или откажитесь'
  return 'Сценарий пройден. «Сбросить демо-данные» — начать заново'
}
