import { QueryClient, notifyManager } from '@tanstack/react-query'

// Уведомления подписчиков — микрозадачей, а не таймером: обновление не зависит от setTimeout (в тестах с подменой часов тоже).
notifyManager.setScheduler(queueMicrotask)

/**
 * Единый клиент серверного состояния. Повторов нет: у пользователя есть явные кнопки «Повторить»,
 * а ошибка HTTP не должна скрываться автоматическими повторами. Обновление при фокусе окна выключено —
 * данные меняются по опросу, который включают конкретные экраны.
 */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: 0 } },
})
