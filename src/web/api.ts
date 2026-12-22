export interface Config { google: boolean; github: boolean; email: boolean; listens: boolean; dev: boolean; hasTables: boolean; hasKey: boolean }
export interface User { id: string; name: string; email: string }
export interface BoardInfo { id: string; title: string; host: boolean; joinCode: string }
export interface BoardListing { id: string; title: string; mine: number; host: string; createdAt: number }
export interface Member { id: string; name: string; email?: string; host: boolean }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const raw = init.body instanceof Blob
  let res: Response
  try {
    res = await fetch(`/api/${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: init.body === undefined ? {} : { 'content-type': raw ? 'audio/wav' : 'application/json' },
      body: init.body === undefined ? undefined : raw ? (init.body as Blob) : JSON.stringify(init.body),
    })
  } catch {
    throw new ApiError(0, 'No connection. Check your signal and try again.')
  }
  const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null
  if (!res.ok) throw new ApiError(res.status, data?.error ?? data?.message ?? 'That didn’t work. Try again.')
  return data as T
}

export const why = (error: unknown) => (error instanceof Error ? error.message : 'That didn’t work. Try again.')
