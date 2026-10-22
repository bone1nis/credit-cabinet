import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'

/**
 * Сессия доступа к backend. Токен хранится только в памяти вкладки: при перезагрузке страницы
 * демонстрационный вход выполняется заново (entities/session). role — роль, под которой получен токен:
 * по ней экран отличает свежий вход от устаревшего при быстром переключении ролей.
 */
interface SessionState {
  token: string | null
  role: string | null
  setSession: (role: string, token: string) => void
  clear: () => void
}

export const sessionStore = createStore<SessionState>()((set) => ({
  token: null,
  role: null,
  setSession: (role, token) => set({ role, token }),
  clear: () => set({ role: null, token: null }),
}))

export const getAuthToken = () => sessionStore.getState().token
export const setAuthToken = (value: string | null) => sessionStore.setState({ token: value })
/** Роль, под которой выдан текущий токен (реактивно). */
export const useSessionRole = () => useStore(sessionStore, (s) => s.role)
