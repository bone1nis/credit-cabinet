import { create } from 'zustand'

interface ToastState {
  message: { text: string; key: number } | null
  show: (text: string) => void
  hide: () => void
}

/** Глобальное состояние уведомления (zustand): показать можно откуда угодно, компонент Toaster отрисовывает одно. */
export const useToastStore = create<ToastState>()((set) => ({
  message: null,
  show: (text) => set({ message: { text, key: Date.now() } }),
  hide: () => set({ message: null }),
}))

/** Стабильный API для компонентов: toast.show('текст'). Не вызывает перерисовок при смене сообщения. */
const api = { show: (text: string) => useToastStore.getState().show(text) }
export const useToast = () => api
