import type { BoardRoom } from './board'

export interface Env {
  DB: D1Database
  BOARD: DurableObjectNamespace<BoardRoom>
  ASSETS: Fetcher
  /** Missing in local development; phones then use their own speech recognition, or typing. */
  AI?: Ai
  EMAIL?: SendEmail
  EMAIL_FROM?: string
  BETTER_AUTH_SECRET?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  GITHUB_CLIENT_ID?: string
  GITHUB_CLIENT_SECRET?: string
  /** Local development only: every sign-in code is this one, and no email is sent. */
  DEV_FIXED_CODE?: string
}

/** The fixed code works only on this computer or a local network over plain http, even if it is set by mistake. */
export function devCode(env: Env, url: URL): string | undefined {
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+)$/.test(url.hostname)
  return local && url.protocol === 'http:' ? env.DEV_FIXED_CODE : undefined
}
