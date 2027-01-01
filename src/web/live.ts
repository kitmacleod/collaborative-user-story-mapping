import { useSyncExternalStore } from 'react'
import {
  DEFAULT_LEGEND, layout, type Card, type Change, type Layout, type Meta, type Op, type Person, type Release, type Screen, type ToClient,
} from '../shared/model'
import { api, ApiError } from './api'

export interface View {
  status: 'joining' | 'live' | 'reconnecting' | 'gone'
  /** Why the map can't be opened, when status is 'gone'. */
  why: string
  meta: Meta
  cards: Map<string, Card>
  releases: Map<string, Release>
  map: Layout
  people: Person[]
  me: string
  host: boolean
  /** Edits made here that the server hasn't confirmed yet. */
  unsent: number
  /** Stickies that arrived in the last few seconds, so the room can spot them. */
  fresh: ReadonlySet<string>
}

interface Pending { op: Op; done: (why: string | null) => void }

const EMPTY_META: Meta = { title: '', begins: '', ends: '', focus: null, legend: DEFAULT_LEGEND }

/**
 * The connection to one map. Edits show at once, are kept until the server confirms them,
 * and are sent again after a dropped signal. New stickies also survive closing the page.
 */
export class Live {
  private ws: WebSocket | null = null
  private tries = 0
  private stopped = false
  private joined = false
  private retry?: ReturnType<typeof setTimeout>
  private pulse?: ReturnType<typeof setInterval>
  private heard = 0
  private pending = new Map<string, Pending>()
  private listeners = new Set<() => void>()
  private server = { meta: EMPTY_META, cards: new Map<string, Card>(), releases: new Map<string, Release>() }
  private rest: Pick<View, 'status' | 'why' | 'people' | 'me' | 'host'> = { status: 'joining', why: '', people: [], me: '', host: false }
  private fresh = new Set<string>()
  private view: View

  constructor(readonly board: string, private screen: Screen, private user: { id: string; name: string }) {
    for (const [ref, op] of this.saved()) this.pending.set(ref, { op, done: () => {} })
    this.view = this.build()
  }

  open() {
    this.stopped = false
    addEventListener('online', this.wake)
    document.addEventListener('visibilitychange', this.wake)
    this.connect()
  }

  close() {
    this.stopped = true
    removeEventListener('online', this.wake)
    document.removeEventListener('visibilitychange', this.wake)
    clearTimeout(this.retry)
    clearInterval(this.pulse)
    this.ws?.close()
    this.ws = null
  }

  /** Make an edit. Resolves with null once saved, or with the reason it was refused. */
  do(op: Op): Promise<string | null> {
    return new Promise((done) => {
      const ref = crypto.randomUUID()
      this.pending.set(ref, { op, done })
      this.save()
      this.changed()
      if (this.rest.status === 'live') this.ws?.send(JSON.stringify({ ref, op }))
    })
  }

  /* ---- Connection ---- */

  private connect() {
    clearTimeout(this.retry)
    clearInterval(this.pulse)
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/boards/${this.board}/live?screen=${this.screen}`)
    this.ws = ws
    this.heard = Date.now()
    ws.onmessage = (e) => {
      if (ws !== this.ws) return
      this.heard = Date.now()
      if (e.data !== 'pong') this.receive(JSON.parse(e.data) as ToClient)
    }
    ws.onclose = (e) => { if (ws === this.ws) void this.dropped(e) }
    this.pulse = setInterval(() => {
      if (Date.now() - this.heard > 40_000) return this.reconnect() // the phone changed network without telling us
      if (ws.readyState === WebSocket.OPEN) ws.send('ping')
    }, 15_000)
  }

  private reconnect() {
    const old = this.ws
    this.ws = null
    old?.close()
    this.setRest({ status: this.joined ? 'reconnecting' : 'joining' })
    this.connect()
  }

  /** Phones suspend pages when locked; catch up as soon as the page is looked at again. */
  private wake = () => {
    if (this.stopped || document.hidden || this.rest.status === 'gone') return
    if (this.ws?.readyState !== WebSocket.OPEN || Date.now() - this.heard > 20_000) { this.tries = 0; this.reconnect() }
  }

  private async dropped(e: CloseEvent) {
    clearInterval(this.pulse)
    if (this.stopped) return
    if (e.code === 4403 || e.code === 4404) return this.gone(e.reason)
    this.setRest({ status: this.joined ? 'reconnecting' : 'joining' })
    const dead = this.ws
    // A refused connection looks the same as no signal, so ask plainly which it was.
    try {
      await api(`boards/${this.board}`)
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return this.gone(error.message)
    }
    if (this.stopped || this.ws !== dead) return
    // Spread out, so a room full of phones doesn't all come back in the same instant.
    const wait = Math.min(8000, 400 * 2 ** this.tries++) * (0.6 + Math.random() * 0.8)
    this.retry = setTimeout(() => this.connect(), wait)
  }

  private gone(reason: string) {
    this.close()
    this.setRest({ status: 'gone', why: reason || 'This map can’t be opened.' })
  }

  private receive(m: ToClient) {
    if (m.t === 'snapshot') {
      this.server = { meta: m.meta, cards: new Map(m.cards.map((c) => [c.id, c])), releases: new Map(m.releases.map((r) => [r.id, r])) }
      this.rest = { status: 'live', why: '', people: m.people, me: m.me, host: m.host }
      this.tries = 0
      this.joined = true
      for (const [ref, { op }] of this.pending) this.ws?.send(JSON.stringify({ ref, op }))
      this.changed()
    } else if (m.t === 'people') {
      this.setRest({ people: m.people })
    } else {
      if (m.t === 'change') this.take(m.change, !!m.ref && this.pending.has(m.ref))
      if (m.ref) this.settle(m.ref, m.t === 'refused' ? m.why : null)
      this.changed()
    }
  }

  private take(c: Change, mine: boolean) {
    const { cards, releases } = this.server
    if (c.set === 'card') {
      if (!cards.has(c.card.id) && !mine) this.highlight(c.card.id)
      cards.set(c.card.id, c.card)
    } else if (c.set === 'card.gone') cards.delete(c.id)
    else if (c.set === 'release') releases.set(c.release.id, c.release)
    else if (c.set === 'release.gone') releases.delete(c.id)
    else this.server.meta = c.meta
  }

  private highlight(id: string) {
    this.fresh.add(id)
    setTimeout(() => { this.fresh.delete(id); this.changed() }, 5000)
  }

  private settle(ref: string, reason: string | null) {
    const p = this.pending.get(ref)
    if (!p) return
    this.pending.delete(ref)
    this.save()
    p.done(reason)
  }

  /* ---- New stickies kept on this phone until they're saved ---- */

  private get key() { return `storywall:unsent:${this.board}:${this.user.id}` }
  private save() {
    const adds = [...this.pending].filter(([, p]) => p.op.op === 'card.add').map(([ref, p]) => [ref, p.op])
    try {
      if (adds.length) localStorage.setItem(this.key, JSON.stringify(adds))
      else localStorage.removeItem(this.key)
    } catch { /* private browsing: they still live in memory */ }
  }
  private saved(): [string, Op][] {
    try { return JSON.parse(localStorage.getItem(this.key) ?? '[]') } catch { return [] }
  }

  /* ---- What the screen shows: the server's map with unconfirmed edits on top ---- */

  private build(): View {
    const cards = new Map(this.server.cards)
    const releases = new Map(this.server.releases)
    let meta = this.server.meta
    const me = this.rest.me || this.user.id
    for (const { op } of this.pending.values()) {
      if (op.op === 'card.add') {
        if (cards.has(op.id)) continue
        cards.set(op.id, {
          id: op.id, kind: op.kind, rule: op.rule, text: op.text, color: op.color ?? 'yellow', parent: op.parent ?? null, release: op.release ?? null,
          pos: 1e9 + cards.size, personas: [], done: false, votes: [], authorId: me, authorName: this.user.name, createdAt: Date.now(),
        })
      } else if (op.op === 'card.edit' || op.op === 'card.move') {
        const card = cards.get(op.id)
        const { op: _, ...patch } = op
        if (card) cards.set(op.id, { ...card, ...patch })
      } else if (op.op === 'card.sort') {
        const card = cards.get(op.id)
        if (card) cards.set(op.id, { ...card, theme: op.theme })
      } else if (op.op === 'speak') {
        meta = { ...meta, speaksFor: { ...meta.speaksFor, [me]: op.for } }
      } else if (op.op === 'card.vote') {
        const card = cards.get(op.id)
        if (card) cards.set(op.id, { ...card, votes: [...card.votes.filter((v) => v !== me), ...(op.on ? [me] : [])] })
      } else if (op.op === 'card.delete') cards.delete(op.id)
      else if (op.op === 'release.add') releases.set(op.id, { id: op.id, name: op.name, outcome: op.outcome, pos: 1e9 })
      else if (op.op === 'release.edit') {
        const release = releases.get(op.id)
        const { op: _, ...patch } = op
        if (release) releases.set(op.id, { ...release, ...patch })
      } else if (op.op === 'release.delete') releases.delete(op.id)
      else if (op.op === 'focus') meta = { ...meta, focus: op.step, ask: op.ask ?? null }
      else if (op.op === 'meta.edit') {
        const { op: _, legend, report, ...patch } = op
        meta = { ...meta, ...patch, legend: { ...meta.legend, ...legend }, report: { ...meta.report, ...report } }
      }
    }
    return { ...this.rest, meta, cards, releases, map: layout(cards.values(), releases.values()), unsent: this.pending.size, fresh: new Set(this.fresh) }
  }

  private setRest(patch: Partial<typeof this.rest>) { this.rest = { ...this.rest, ...patch }; this.changed() }
  private changed() { this.view = this.build(); this.listeners.forEach((f) => f()) }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  current = () => this.view
}

export const useLive = (live: Live) => useSyncExternalStore(live.subscribe, live.current)
