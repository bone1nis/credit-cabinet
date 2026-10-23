import { env } from '@/shared/config'
import { getAuthToken } from './session'

/** Ошибка обмена с API. `status` = 0, если ответа не было вовсе. */
export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  /** Ошибки по полям из тела ответа { fields }; имена совпадают с ключами анкеты. */
  readonly fields?: Readonly<Record<string, string>>

  constructor(message: string, status = 0, code?: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

/**
 * Общий HTTP-транспорт. Ничего не знает о заявках.
 * Тело ошибки ожидается в виде { code, message } (см. docs/api-draft.md).
 * При ошибке всегда бросает ApiError — подмены ответа нет.
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!env.apiBaseUrl) {
    throw new ApiError('Для HTTP-режима задайте VITE_API_BASE_URL (см. .env.example).')
  }

  const isForm = options.body instanceof FormData
  const token = getAuthToken()
  let response: Response
  try {
    response = await fetch(`${env.apiBaseUrl}${path}`, {
      method: options.method ?? 'GET',
      signal: options.signal,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
      body:
        options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError('Нет связи с банком. Проверьте подключение и повторите действие.')
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { code?: string; message?: string; fields?: Record<string, unknown> }
      | null
    const fields = Object.fromEntries(
      Object.entries(payload?.fields && typeof payload.fields === 'object' ? payload.fields : {}).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    )
    throw new ApiError(
      payload?.message ?? `Не удалось выполнить действие (код ${response.status}). Повторите позже.`,
      response.status,
      payload?.code,
      Object.keys(fields).length ? fields : undefined,
    )
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
