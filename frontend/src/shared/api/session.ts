/**
 * Токен доступа к backend. Хранится только в памяти вкладки: при перезагрузке страницы
 * демонстрационный вход выполняется заново (entities/session).
 */
let token: string | null = null

export const getAuthToken = () => token
export const setAuthToken = (value: string | null) => {
  token = value
}
