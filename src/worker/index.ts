import type { CardKind } from '../shared/model'
import { auth, hasTables, signInWays, type Mail } from './auth'
import { devCode, type Env } from './env'
import { toPoints, transcribe } from './speech'

export { BoardRoom } from './board'

class Fail extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

/** Easy to read out across a room: no 0/O, 1/I/L. */
function joinCode(): string {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  let code = ''
  while (code.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 248 && code.length < 8) code += letters[b % letters.length]
    }
  }
  return code
}

interface User { id: string; name: string; email: string }
interface BoardRow { id: string; title: string; owner_id: string; join_code: string }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    try {
      // Phones only allow the microphone over https.
      if (url.protocol === 'http:' && !env.DEV_FIXED_CODE) {
        url.protocol = 'https:'
        return Response.redirect(url.href, 301)
      }
      if (!url.pathname.startsWith('/api/')) return page(await env.ASSETS.fetch(request as never) as never)
      if (request.method !== 'GET' || request.headers.get('upgrade')) {
        const origin = request.headers.get('origin')
        if (origin !== url.origin) throw new Fail(403, 'That request came from another site.')
      }
      return await api(request, env, url)
    } catch (error) {
      if (error instanceof Fail) return json({ error: error.message }, error.status)
      console.error(error)
      return json({ error: 'Something broke on our side. Try again.' }, 500)
    }
  },
}

function page(response: Response): Response {
  const out = new Response(response.body, response)
  out.headers.set('x-content-type-options', 'nosniff')
  out.headers.set('x-frame-options', 'DENY')
  out.headers.set('referrer-policy', 'same-origin')
  out.headers.set('permissions-policy', 'microphone=(self), camera=(), geolocation=()')
  out.headers.set(
    'content-security-policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  )
  return out
}

async function api(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.slice('/api/'.length)
  const method = request.method

  if (path === 'config') {
    return json({ ...signInWays(env, url), listens: !!env.AI, dev: !!devCode(env, url), hasTables: await hasTables(env), hasKey: !!env.BETTER_AUTH_SECRET })
  }
  if (path.startsWith('auth/')) {
    const mail: Mail = {}
    const response = await auth(env, url, mail).handler(request as Request)
    if (mail.problem) throw new Fail(429, mail.problem)
    return response
  }

  const session = await auth(env, url).api.getSession({ headers: request.headers })
  if (!session) throw new Fail(401, 'Sign in first.')
  const me: User = session.user

  if (path === 'boards' && method === 'GET') {
    const { results } = await env.DB.prepare(
      `select b.id, b.title, b.owner_id = ?1 as mine, u.name as host, b.created_at as createdAt
       from board_member m join board b on b.id = m.board_id join "user" u on u.id = b.owner_id
       where m.user_id = ?1 order by m.joined_at desc limit 200`,
    ).bind(me.id).all()
    return json(results)
  }

  if (path === 'boards' && method === 'POST') {
    const { title: raw } = await body<{ title?: unknown }>(request)
    const title = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
    if (!title) throw new Fail(400, 'Give the map a name.')
    const id = crypto.randomUUID()
    await env.DB.batch([
      env.DB.prepare('insert into board (id, title, owner_id, join_code, created_at) values (?, ?, ?, ?, ?)').bind(id, title, me.id, joinCode(), Date.now()),
      env.DB.prepare('insert into board_member (board_id, user_id, joined_at) values (?, ?, ?)').bind(id, me.id, Date.now()),
    ])
    await env.BOARD.getByName(id).start(title)
    return json({ id }, 201)
  }

  const join = path.match(/^join\/([A-Za-z0-9]{8})$/)
  if (join && method === 'POST') {
    const board = await env.DB.prepare('select id from board where join_code = ?').bind(join[1]!.toUpperCase()).first<{ id: string }>()
    if (!board) throw new Fail(404, 'That join link doesn’t work any more. Ask the host for the new one.')
    await env.DB.prepare('insert or ignore into board_member (board_id, user_id, joined_at) values (?, ?, ?)').bind(board.id, me.id, Date.now()).run()
    return json({ id: board.id })
  }

  const match = path.match(/^boards\/([0-9a-f-]{36})(?:\/(.+))?$/)
  if (match) return board(request, env, url, me, match[1]!, match[2] ?? '')
  throw new Fail(404, 'Nothing here.')
}

async function board(request: Request, env: Env, url: URL, me: User, id: string, action: string): Promise<Response> {
  const row = await env.DB.prepare(
    'select b.id, b.title, b.owner_id, b.join_code from board b join board_member m on m.board_id = b.id where b.id = ? and m.user_id = ?',
  ).bind(id, me.id).first<BoardRow>()
  if (!row) throw new Fail(404, 'You’re not on this map. Ask the host for the join link.')
  const host = row.owner_id === me.id
  const room = env.BOARD.getByName(id)
  const route = `${request.method} ${action}`
  const hostOnly = () => { if (!host) throw new Fail(403, 'Only the host can do that.') }

  switch (route) {
    case 'GET ':
      return json({ id, title: row.title, host, joinCode: row.join_code })

    case 'DELETE ':
      hostOnly()
      await env.DB.prepare('delete from board where id = ?').bind(id).run()
      await room.erase()
      return json({ ok: true })

    case 'GET live': {
      if (request.headers.get('upgrade') !== 'websocket') throw new Fail(426, 'This address is for live updates.')
      const headers = new Headers({
        upgrade: 'websocket',
        'x-user-id': me.id,
        'x-user-name': encodeURIComponent(me.name || 'Someone'),
        'x-host': host ? '1' : '0',
        'x-screen': url.searchParams.get('screen') === 'wall' ? 'wall' : 'phone',
      })
      return room.fetch(new Request(url, { headers }))
    }

    case 'POST listen': {
      if (!env.AI) throw new Fail(501, 'Speech-to-text isn’t switched on here. Type it instead.')
      const kind = kindOf(url.searchParams.get('kind'))
      if (Number(request.headers.get('content-length') ?? 0) > MAX_AUDIO) throw new Fail(413, 'That was too long. Say one point at a time.')
      if (!(await room.maySpeak(me.id))) throw new Fail(429, 'That’s a lot in one minute. Give it a moment.')
      const wav = await request.arrayBuffer()
      if (wav.byteLength > MAX_AUDIO) throw new Fail(413, 'That was too long. Say one point at a time.')
      const heard = await transcribe(env.AI, wav)
      if (!heard) throw new Fail(422, 'We didn’t catch that. Hold the phone closer and try again.')
      return json({ heard, points: await toPoints(env, heard, kind) })
    }

    case 'POST split': {
      const { text, kind } = await body<{ text?: unknown; kind?: unknown }>(request)
      if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new Fail(400, 'Nothing to split.')
      if (!(await room.maySpeak(me.id))) throw new Fail(429, 'That’s a lot in one minute. Give it a moment.')
      return json({ heard: text, points: await toPoints(env, text, kindOf(kind)) })
    }

    case 'GET members': {
      const { results } = await env.DB.prepare(
        'select u.id, u.name, u.email, u.id = ? as host from board_member m join "user" u on u.id = m.user_id where m.board_id = ? order by m.joined_at',
      ).bind(row.owner_id, id).all<{ id: string; name: string; email: string; host: number }>()
      // Emails are for the host only, to tell people with the same name apart.
      return json(results.map((r) => ({ ...r, host: !!r.host, email: host ? r.email : undefined })))
    }

    case 'POST new-link':
      hostOnly()
      return json({ joinCode: await newLink(env, id) })
  }

  const member = action.match(/^members\/([\w-]{8,64})$/)
  if (member && request.method === 'DELETE') {
    hostOnly()
    if (member[1] === me.id) throw new Fail(400, 'You can’t remove yourself from your own map.')
    await env.DB.prepare('delete from board_member where board_id = ? and user_id = ?').bind(id, member[1]!).run()
    await room.dropPerson(member[1]!)
    // They still have the old link, so it has to stop working.
    return json({ joinCode: await newLink(env, id) })
  }
  throw new Fail(404, 'Nothing here.')
}

/** 35 seconds of 16 kHz mono sound. Phones stop recording at 30. */
const MAX_AUDIO = 35 * 16_000 * 2

const kindOf = (v: unknown): CardKind => (v === 'persona' || v === 'activity' || v === 'step' || v === 'rule' ? v : 'note')

async function newLink(env: Env, boardId: string): Promise<string> {
  const code = joinCode()
  await env.DB.prepare('update board set join_code = ? where id = ?').bind(code, boardId).run()
  return code
}

async function body<T>(request: Request): Promise<T> {
  try {
    const value = await request.json()
    if (value && typeof value === 'object') return value as T
  } catch { /* handled below */ }
  throw new Fail(400, 'That request wasn’t valid.')
}
