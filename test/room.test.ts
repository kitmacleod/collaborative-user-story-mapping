import { exports } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Op, ToClient } from '../src/shared/model'
import { hasTables } from '../src/worker/auth'

const ORIGIN = 'http://localhost'
const app = (exports as any).default as Fetcher
const call = (path: string, init: RequestInit = {}, cookie = '') =>
  app.fetch(ORIGIN + path, { ...init, headers: { origin: ORIGIN, cookie, ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers } } as any)
const post = (path: string, body: unknown, cookie = '') => call(path, { method: 'POST', body: JSON.stringify(body) }, cookie)

async function signIn(name: string): Promise<string> {
  const email = `${name.toLowerCase()}@example.com`
  expect((await post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' })).status).toBe(200)
  const res = await post('/api/auth/sign-in/email-otp', { email, otp: '123456', name })
  expect(res.status).toBe(200)
  return res.headers.getSetCookie().map((c: string) => c.split(';')[0]).join('; ')
}

class Client {
  seen: ToClient[] = []
  private waiting: (() => void)[] = []
  closed?: number
  constructor(private ws: WebSocket) {
    ws.addEventListener('message', (e) => { this.seen.push(JSON.parse(e.data as string)); this.waiting.splice(0).forEach((f) => f()) })
    ws.addEventListener('close', (e) => { this.closed = e.code; this.waiting.splice(0).forEach((f) => f()) })
    ws.accept()
  }
  async until<T>(find: () => T | undefined | false): Promise<T> {
    for (;;) {
      const hit = find()
      if (hit) return hit
      await new Promise<void>((r) => this.waiting.push(r))
    }
  }
  /** Sends an edit and waits for the server's answer to it. */
  async do(op: Op, ref: string = crypto.randomUUID()) {
    const from = this.seen.length
    this.ws.send(JSON.stringify({ ref, op }))
    return this.until(() => this.seen.slice(from).find((m) => 'ref' in m && m.ref === ref))
  }
  drop() { this.ws.close() }
}

async function open(board: string, cookie: string, screen = 'phone') {
  const res = await call(`/api/boards/${board}/live?screen=${screen}`, { headers: { upgrade: 'websocket' } }, cookie)
  if (!res.webSocket) return { status: res.status }
  const client = new Client(res.webSocket as any)
  const snap = await client.until(() => client.seen.find((m) => m.t === 'snapshot'))
  return { status: 101, client, snap }
}
const nid = () => crypto.randomUUID()

let host = '', guest = '', stranger = '', board = '', code = ''
beforeAll(async () => {
  host = await signIn('Host'); guest = await signIn('Guest'); stranger = await signIn('Stranger')
  board = ((await (await post('/api/boards', { title: 'Tool library' }, host)).json()) as any).id
  code = ((await (await call(`/api/boards/${board}`, {}, host)).json()) as any).joinCode
  expect((await post(`/api/join/${code}`, {}, guest)).status).toBe(200)
})

describe('who can get in', () => {
  it('needs a sign-in, and a place on the map', async () => {
    expect((await call('/api/boards')).status).toBe(401)
    expect((await call(`/api/boards/${board}`, {}, stranger)).status).toBe(404)
    expect((await open(board, stranger)).status).toBe(404)
    expect((await post('/api/join/AAAAAAAA', {}, stranger)).status).toBe(404)
  })
  it('refuses a wrong code', async () => {
    await post('/api/auth/email-otp/send-verification-otp', { email: 'x@example.com', type: 'sign-in' })
    expect((await post('/api/auth/sign-in/email-otp', { email: 'x@example.com', otp: '000000' })).status).toBe(400)
  })
  it('refuses edits and live connections started by another site', async () => {
    const headers = { origin: 'https://evil.example', cookie: host }
    expect((await call('/api/boards', { method: 'POST', body: '{}', headers })).status).toBe(403)
    expect((await call(`/api/boards/${board}/live`, { headers: { ...headers, upgrade: 'websocket' } })).status).toBe(403)
  })
  it('only lets the host delete the map, change the link or see emails', async () => {
    expect((await call(`/api/boards/${board}`, { method: 'DELETE' }, guest)).status).toBe(403)
    expect((await post(`/api/boards/${board}/new-link`, {}, guest)).status).toBe(403)
    expect(await (await call(`/api/boards/${board}/members`, {}, guest)).text()).not.toContain('@')
  })
})

describe('the live room', () => {
  it('shows a phone’s sticky on the wall, and keeps it for people who come later', async () => {
    const wall = (await open(board, host, 'wall')).client!
    const phone = (await open(board, guest)).client!
    const id = nid()
    await phone.do({ op: 'card.add', id, kind: 'step', text: 'Pick a time' })
    const seen = await wall.until(() => wall.seen.find((m) => m.t === 'change' && m.change.set === 'card' && m.change.card.id === id))
    expect(seen).toMatchObject({ by: 'Guest', change: { card: { text: 'Pick a time', authorName: 'Guest' } } })
    wall.drop(); phone.drop()
    const later = await open(board, guest)
    expect((later.snap as any).cards.map((c: any) => c.id)).toContain(id)
    later.client!.drop()
  })

  it('enforces one point per sticky on the server', async () => {
    const phone = (await open(board, guest)).client!
    const answer = await phone.do({ op: 'card.add', id: nid(), kind: 'note', text: 'Pick a time and then get a text' })
    expect(answer).toMatchObject({ t: 'refused', why: expect.stringContaining('2 points') })
    phone.drop()
  })

  it('saves a resent sticky once', async () => {
    const phone = (await open(board, guest)).client!
    const op: Op = { op: 'card.add', id: nid(), kind: 'note', text: 'Sent twice' }
    expect((await phone.do(op)).t).toBe('change')
    expect((await phone.do(op)).t).toBe('ok')
    phone.drop()
  })

  it('protects other people’s words but lets anyone move them', async () => {
    const wall = (await open(board, host, 'wall')).client!, phone = (await open(board, guest)).client!
    const step = nid(), id = nid()
    await wall.do({ op: 'card.add', id: step, kind: 'step', text: 'Choose the doctor' })
    await wall.do({ op: 'card.add', id, kind: 'note', text: 'See their photo' })
    expect((await phone.do({ op: 'card.edit', id, text: 'Something else' })).t).toBe('refused')
    expect((await phone.do({ op: 'card.delete', id })).t).toBe('refused')
    expect((await phone.do({ op: 'card.move', id, parent: step, release: null, pos: 1 })).t).toBe('change')
    expect((await phone.do({ op: 'card.move', id, parent: id, release: null, pos: 1 })).t).toBe('refused')
    expect((await phone.do({ op: 'release.add', id: nid(), name: 'R1', outcome: '' })).t).toBe('refused')
    expect((await phone.do({ op: 'focus', step })).t).toBe('refused')
    wall.drop(); phone.drop()
  })

  it('brings a deleted sticky back exactly as it was', async () => {
    const phone = (await open(board, guest)).client!
    const id = nid()
    const added = await phone.do({ op: 'card.add', id, kind: 'note', text: 'Deleted by mistake', color: 'pink' }) as any
    await phone.do({ op: 'card.delete', id })
    expect((await phone.do({ op: 'card.restore', id }) as any).change.card).toEqual(added.change.card)
    phone.drop()
  })

  it('gives each person five votes', async () => {
    const phone = (await open(board, guest)).client!
    const ids = Array.from({ length: 6 }, nid)
    for (const [i, id] of ids.entries()) await phone.do({ op: 'card.add', id, kind: 'note', text: `Vote option ${i}` })
    for (const id of ids.slice(0, 5)) expect((await phone.do({ op: 'card.vote', id, on: true })).t).toBe('change')
    expect(await phone.do({ op: 'card.vote', id: ids[5]!, on: true })).toMatchObject({ t: 'refused', why: expect.stringContaining('5 votes') })
    phone.drop()
  })

  it('keeps the host’s report text, one box at a time, with its line breaks', async () => {
    const wall = (await open(board, host, 'wall')).client!, phone = (await open(board, guest)).client!
    await wall.do({ op: 'meta.edit', report: { purpose: 'Choose what to build' } })
    await wall.do({ op: 'meta.edit', report: { next: 'Ana  tries it\nBo reports back ' } })
    expect((await phone.do({ op: 'meta.edit', report: { next: 'Mine now' } })).t).toBe('refused')
    expect((await wall.do({ op: 'meta.edit', report: { next: 'x'.repeat(1501) } })).t).toBe('refused')
    expect((await wall.do({ op: 'meta.edit', report: { next: 5 as any } })).t).toBe('refused')
    wall.drop(); phone.drop()
    const later = await open(board, guest)
    expect((later.snap as any).meta.report).toEqual({ purpose: 'Choose what to build', next: 'Ana tries it\nBo reports back' })
    later.client!.drop()
  })

  it('lets anyone sort notes into themes, with votes of their own', async () => {
    const phone = (await open(board, await signIn('Sorter').then(async (c) => { await post(`/api/join/${code}`, {}, c); return c }))).client!
    const theme = nid(), note = nid(), step = nid()
    await phone.do({ op: 'card.add', id: theme, kind: 'theme', text: 'People feel unsafe alone' })
    await phone.do({ op: 'card.add', id: note, kind: 'note', text: 'Nobody knows where I am' })
    await phone.do({ op: 'card.add', id: step, kind: 'step', text: 'Walk there' })
    expect(await phone.do({ op: 'card.sort', id: note, theme })).toMatchObject({ change: { card: { theme } } })
    expect((await phone.do({ op: 'card.sort', id: note, theme: step })).t).toBe('refused')
    expect((await phone.do({ op: 'card.sort', id: step, theme })).t).toBe('refused')
    expect((await phone.do({ op: 'card.move', id: note, parent: step, release: null, pos: 1 }) as any).change.card.theme).toBe(theme)
    const ids = Array.from({ length: 5 }, nid)
    for (const [i, id] of ids.entries()) { await phone.do({ op: 'card.add', id, kind: 'note', text: `Another option ${i}` }); await phone.do({ op: 'card.vote', id, on: true }) }
    expect((await phone.do({ op: 'card.vote', id: theme, on: true })).t).toBe('change')
    expect((await phone.do({ op: 'card.vote', id: note, on: true })).t).toBe('refused')
    phone.drop()
  })

  it('lets each person choose their own group, from the host’s list', async () => {
    const wall = (await open(board, host, 'wall')).client!, opened = await open(board, guest), phone = opened.client!
    const group = nid(), me = (opened.snap as any).me
    expect((await phone.do({ op: 'meta.edit', groups: [{ id: group, name: 'Landowners' }] })).t).toBe('refused')
    await wall.do({ op: 'meta.edit', groups: [{ id: group, name: 'Landowners' }, { id: nid(), name: ' ' }] })
    expect((await phone.do({ op: 'speak', for: nid() })).t).toBe('refused')
    expect(await phone.do({ op: 'speak', for: group })).toMatchObject({ change: { meta: { groups: [{ name: 'Landowners' }], speaksFor: { [me]: group } } } })
    expect(await phone.do({ op: 'speak', for: null })).toMatchObject({ change: { meta: { speaksFor: { [me]: null } } } })
    wall.drop(); phone.drop()
  })

  it('runs the agent layer: off at first, switched by the host, and hidden rather than deleted', async () => {
    const opened = await open(board, host, 'wall'), wall = opened.client!, phone = (await open(board, guest)).client!
    const step = nid(), goal = nid(), late = nid()
    expect((opened.snap as any).meta.agents).toBeFalsy()
    await wall.do({ op: 'card.add', id: step, kind: 'step', text: 'Draft the rainfall section' })
    expect((await phone.do({ op: 'meta.edit', agents: true })).t).toBe('refused')
    expect((await wall.do({ op: 'focus', step, ask: 'goal' })).t).toBe('refused')
    await wall.do({ op: 'meta.edit', agents: true })
    expect((await phone.do({ op: 'card.edit', id: step, who: 'agent' })).t).toBe('refused')
    expect((await wall.do({ op: 'card.edit', id: step, who: 'robot' as any })).t).toBe('refused')
    expect((await wall.do({ op: 'card.edit', id: goal, may: 'decide' })).t).toBe('refused')
    expect(await wall.do({ op: 'card.edit', id: step, who: 'agent', may: 'recommend' })).toMatchObject({ change: { card: { who: 'agent', may: 'recommend' } } })
    expect(await wall.do({ op: 'focus', step, ask: 'goal' })).toMatchObject({ change: { meta: { focus: step, ask: 'goal' } } })

    expect(await phone.do({ op: 'card.add', id: goal, kind: 'rule', rule: 'goal', text: 'A draft the hydrologist can check', parent: step })).toMatchObject({ change: { card: { kind: 'rule', rule: 'goal', parent: step } } })
    expect((await phone.do({ op: 'card.add', id: nid(), kind: 'rule', rule: 'nope' as any, text: 'Never publish', parent: step })).t).toBe('refused')
    expect((await phone.do({ op: 'card.add', id: nid(), kind: 'rule', rule: 'goal', text: 'Never publish', parent: goal })).t).toBe('refused')
    expect((await phone.do({ op: 'card.vote', id: goal, on: true })).t).toBe('refused')
    expect((await phone.do({ op: 'card.move', id: goal, parent: null, release: null, pos: 1 })).t).toBe('refused')
    expect(await phone.do({ op: 'card.edit', id: goal, rule: 'handoff' })).toMatchObject({ change: { card: { rule: 'handoff' } } })

    expect(await wall.do({ op: 'meta.edit', agents: false })).toMatchObject({ change: { meta: { agents: false, ask: null } } })
    expect((await phone.do({ op: 'card.add', id: late, kind: 'rule', rule: 'recovery', text: 'Stop and ask', parent: step })).t).toBe('change')
    wall.drop(); phone.drop()
    const again = await open(board, host, 'wall'), cards = (again.snap as any).cards
    expect(cards.filter((c: any) => c.kind === 'rule')).toHaveLength(2)
    expect(cards.find((c: any) => c.id === step)).toMatchObject({ who: 'agent', may: 'recommend' })
    again.client!.drop()
  })

  it('survives rubbish', async () => {
    const phone = (await open(board, guest)).client!
    for (const op of [null, {}, { op: 'nope' }, { op: 'card.add', id: '../x', kind: 'note', text: 'A b' }, { op: 'card.move', id: 'x', pos: NaN }]) {
      expect((await phone.do(op as any)).t).toBe('refused')
    }
    phone.drop()
  })

  it('removing someone disconnects them and stops the old link', async () => {
    const leaver = await signIn('Leaver')
    await post(`/api/join/${code}`, {}, leaver)
    const phone = (await open(board, leaver)).client!
    const people = await (await call(`/api/boards/${board}/members`, {}, host)).json() as any[]
    const id = people.find((p) => p.name === 'Leaver').id
    expect((await call(`/api/boards/${board}/members/${id}`, { method: 'DELETE' }, host)).status).toBe(200)
    await phone.until(() => phone.closed)
    expect(phone.closed).toBe(4403)
    expect((await post(`/api/join/${code}`, {}, leaver)).status).toBe(404)
    expect((await open(board, leaver)).status).toBe(404)
  })
})

describe('before it is set up', () => {
  it('says what is missing instead of breaking', async () => {
    expect(await (await call('/api/config')).json()).toMatchObject({ hasTables: true, hasKey: true, email: true })
    const db = (error: string) => ({ DB: { prepare: () => ({ all: async () => { throw new Error(error) } }) } }) as any
    expect(await hasTables(db('D1_ERROR: no such table: board_member: SQLITE_ERROR'))).toBe(false)
    await expect(hasTables(db('D1_ERROR: network'))).rejects.toThrow('network')
  })
})
