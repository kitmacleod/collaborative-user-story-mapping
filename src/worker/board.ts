import { DurableObject } from 'cloudflare:workers'
import {
  DEFAULT_LEGEND, MAX_CARDS, MAX_GROUPS, MAY, NOTE_COLORS, REPORT_NOTE_MAX, RULES, VOTES_EACH, WHO, hasAgent, mayEdit,
  type Card, type Change, type Meta, type NoteColor, type Op, type Person, type Release, type Rule, type Screen, type ToClient, type ToServer,
} from '../shared/model'
import { checkPoint } from '../shared/points'
import type { Env } from './env'

interface Who { id: string; name: string; host: boolean; screen: Screen }

/** Thrown when an edit isn't allowed; the message goes back to the person who tried it. */
class Refused extends Error {}

const REPORT_KEYS = ['message', 'purpose', 'next', 'setting'] as const
const KINDS = ['persona', 'activity', 'step', 'note', 'theme', 'rule']
const str = (v: unknown, max: number, what: string): string => {
  if (typeof v !== 'string') throw new Refused(`Missing ${what}.`)
  const s = v.replace(/\s+/g, ' ').trim()
  if (s.length > max) throw new Refused(`Keep the ${what} under ${max} characters.`)
  return s
}
/** Several lines of text: tidied like str, but the line breaks stay. */
const prose = (v: unknown, max: number, what: string): string => {
  if (typeof v !== 'string') throw new Refused(`Missing ${what}.`)
  if (v.length > max) throw new Refused(`Keep the ${what} under ${max} characters.`)
  return v.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n').trim()
}
const id = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[\w-]{8,40}$/.test(v)) throw new Refused('That item isn’t valid.')
  return v
}
const idOrNull = (v: unknown) => (v == null ? null : id(v))
const position = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Refused('That position isn’t valid.')
  return v
}

/** One live room per story map. It holds the map in SQLite and is the only place edits happen. */
export class BoardRoom extends DurableObject<Env> {
  private cards = new Map<string, Card>()
  private releases = new Map<string, Release>()
  private meta: Meta = { title: 'Untitled map', begins: '', ends: '', focus: null, legend: DEFAULT_LEGEND }
  private spoken = new Map<string, number[]>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const sql = ctx.storage.sql
    // Items are stored whole as JSON. `gone` keeps deleted ones so undo can bring them back.
    sql.exec(`create table if not exists item (
      id text primary key, type text not null, body text not null, gone integer not null default 0
    ) without rowid`)
    for (const row of sql.exec<{ type: string; body: string }>('select type, body from item where gone = 0')) {
      const body = JSON.parse(row.body)
      if (row.type === 'card') this.cards.set(body.id, body)
      else if (row.type === 'release') this.releases.set(body.id, body)
      else this.meta = body
    }
    // Answered without waking the room, so idle boards cost nothing.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  /* ---- Called by the Worker, which has already checked who is asking ---- */

  async start(title: string) { this.setMeta({ ...this.meta, title }) }

  async erase() {
    for (const ws of this.ctx.getWebSockets()) ws.close(4404, 'This map was deleted')
    this.cards.clear()
    this.releases.clear()
    this.ctx.storage.sql.exec('delete from item')
  }

  async dropPerson(userId: string) {
    for (const ws of this.ctx.getWebSockets(userId)) ws.close(4403, 'You were removed from this map')
  }

  /** Speech is paid for by the second, so one person can't run up the bill. */
  async maySpeak(userId: string): Promise<boolean> {
    const now = Date.now()
    const recent = (this.spoken.get(userId) ?? []).filter((t) => now - t < 60_000)
    if (recent.length >= 20) return false
    this.spoken.set(userId, [...recent, now])
    return true
  }

  override async fetch(request: Request): Promise<Response> {
    const h = request.headers
    const who: Who = {
      id: h.get('x-user-id')!,
      name: decodeURIComponent(h.get('x-user-name')!),
      host: h.get('x-host') === '1',
      screen: h.get('x-screen') === 'wall' ? 'wall' : 'phone',
    }
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server, [who.id])
    server.serializeAttachment(who)
    this.send(server, {
      t: 'snapshot', meta: this.meta, cards: [...this.cards.values()], releases: [...this.releases.values()],
      people: this.people(), me: who.id, host: who.host,
    })
    this.broadcast({ t: 'people', people: this.people() }, server)
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const who = ws.deserializeAttachment() as Who
    let ref = ''
    try {
      if (typeof raw !== 'string' || raw.length > 4000) throw new Refused('That was too big to save.')
      const message = JSON.parse(raw) as ToServer
      ref = String(message.ref ?? '').slice(0, 60)
      const change = this.ctx.storage.transactionSync(() => this.apply(message.op, who))
      if (change) this.broadcast({ t: 'change', change, ref, by: who.name })
      else this.send(ws, { t: 'ok', ref })
      if (message.op.op === 'meta.edit' && message.op.title !== undefined) {
        await this.env.DB.prepare('update board set title = ? where id = ?').bind(this.meta.title, this.ctx.id.name).run()
      }
    } catch (error) {
      if (!(error instanceof Refused)) console.error('Edit failed', error)
      this.send(ws, { t: 'refused', ref, why: error instanceof Refused ? error.message : 'That didn’t save. Try again.' })
    }
  }

  override async webSocketClose(ws: WebSocket) { this.broadcast({ t: 'people', people: this.people(ws) }, ws) }
  override async webSocketError(ws: WebSocket) { this.broadcast({ t: 'people', people: this.people(ws) }, ws) }

  /* ---- Edits ---- */

  /** Returns what changed, or null when there was nothing to do (such as a retry of something already saved). */
  private apply(op: Op, who: Who): Change | null {
    const hostOnly = () => { if (!who.host) throw new Refused('Only the host can change that.') }
    switch (op?.op) {
      case 'card.add': {
        const cardId = id(op.id)
        if (this.exists(cardId)) return null // a phone resending after its signal dropped
        if (this.cards.size >= MAX_CARDS) throw new Refused('This map is full.')
        if (!KINDS.includes(op.kind)) throw new Refused('That kind of sticky isn’t valid.')
        const text = this.point(op.text, op.kind)
        const parent = op.kind === 'note' || op.kind === 'step' ? idOrNull(op.parent) : null
        const release = op.kind === 'note' ? idOrNull(op.release) : null
        if (op.kind === 'rule') return this.setCard(this.newRule(op, cardId, text, who))
        const card: Card = {
          id: cardId, kind: op.kind, text, color: this.color(op.color ?? 'yellow'), parent, release,
          pos: this.last((c) => c.kind === op.kind && c.parent === parent && c.release === release),
          personas: [], done: false, votes: [], authorId: who.id, authorName: who.name, createdAt: Date.now(),
        }
        return this.setCard(card)
      }
      case 'card.edit': {
        const card = this.card(op.id)
        const next = { ...card }
        if (op.text !== undefined || op.color !== undefined) {
          if (!mayEdit(card, who.id, who.host)) throw new Refused(`Only ${card.authorName} or the host can change this sticky.`)
        }
        if (op.text !== undefined) next.text = this.point(op.text, card.kind)
        if (op.color !== undefined) next.color = this.color(op.color)
        if (op.done !== undefined) next.done = !!op.done
        if (op.rule !== undefined) {
          if (card.kind !== 'rule') throw new Refused('Only agent rules can change row.')
          next.rule = this.rule(op.rule)
        }
        if (op.who !== undefined || op.may !== undefined) {
          hostOnly()
          if (card.kind !== 'step') throw new Refused('Only steps are done by a person or an agent.')
          if (op.who !== undefined && !WHO.includes(op.who)) throw new Refused('That didn’t save.')
          if (op.may !== undefined && !MAY.some((m) => m.id === op.may)) throw new Refused('That didn’t save.')
          next.who = op.who ?? card.who
          next.may = op.may ?? card.may
        }
        if (op.personas !== undefined) {
          if (!Array.isArray(op.personas)) throw new Refused('That didn’t save.')
          next.personas = op.personas.filter((p) => this.cards.get(p)?.kind === 'persona')
        }
        return this.setCard(next)
      }
      case 'card.move': {
        const card = this.card(op.id)
        const parent = idOrNull(op.parent)
        const release = idOrNull(op.release)
        const wants = card.kind === 'note' || card.kind === 'rule' ? 'step' : card.kind === 'step' ? 'activity' : null
        if (parent && this.cards.get(parent)?.kind !== wants) throw new Refused('It can’t go there. That spot may have just been deleted.')
        if (card.kind === 'rule' && !parent) throw new Refused('An agent rule needs a step.')
        if (release && !this.releases.has(release)) throw new Refused('That release was just deleted.')
        return this.setCard({ ...card, parent, release: card.kind === 'note' ? release : null, pos: position(op.pos) })
      }
      case 'card.sort': {
        const card = this.card(op.id)
        const theme = idOrNull(op.theme)
        if (card.kind !== 'note') throw new Refused('Only stickies can go in a theme.')
        if (theme && this.cards.get(theme)?.kind !== 'theme') throw new Refused('That theme was just deleted.')
        return this.setCard({ ...card, theme })
      }
      case 'card.vote': {
        const card = this.card(op.id)
        if (card.kind === 'rule') throw new Refused('Agent rules are agreed, not voted on.')
        const has = card.votes.includes(who.id)
        if (has === !!op.on) return null
        if (op.on) {
          let used = 0
          for (const c of this.cards.values()) if ((c.kind === 'theme') === (card.kind === 'theme') && c.votes.includes(who.id)) used++
          if (used >= VOTES_EACH) throw new Refused(`You’ve used all ${VOTES_EACH} votes. Take one back first.`)
        }
        return this.setCard({ ...card, votes: op.on ? [...card.votes, who.id] : card.votes.filter((v) => v !== who.id) })
      }
      case 'card.delete': {
        const card = this.card(op.id)
        if (!mayEdit(card, who.id, who.host)) throw new Refused(`Only ${card.authorName} or the host can delete this sticky.`)
        this.cards.delete(card.id)
        this.bury(card.id)
        return { set: 'card.gone', id: card.id }
      }
      case 'card.restore': {
        const card = this.dug<Card>(op.id, 'card')
        if (!card) return null
        if (!mayEdit(card, who.id, who.host)) throw new Refused('Only its author or the host can bring this back.')
        return this.setCard(card)
      }
      case 'release.add': {
        hostOnly()
        const releaseId = id(op.id)
        if (this.exists(releaseId)) return null
        const name = str(op.name, 60, 'release name')
        if (!name) throw new Refused('Give the release a name.')
        const pos = Math.max(0, ...[...this.releases.values()].map((r) => r.pos)) + 1
        return this.setRelease({ id: releaseId, name, outcome: str(op.outcome, 160, 'outcome'), pos })
      }
      case 'release.edit': {
        hostOnly()
        const release = this.releases.get(op.id)
        if (!release) throw new Refused('That release was just deleted.')
        const next = { ...release }
        if (op.name !== undefined) next.name = str(op.name, 60, 'release name') || release.name
        if (op.outcome !== undefined) next.outcome = str(op.outcome, 160, 'outcome')
        if (op.pos !== undefined) next.pos = position(op.pos)
        return this.setRelease(next)
      }
      case 'release.delete':
        hostOnly()
        if (!this.releases.delete(op.id)) return null
        this.bury(op.id)
        return { set: 'release.gone', id: op.id }
      case 'release.restore': {
        hostOnly()
        const release = this.dug<Release>(op.id, 'release')
        return release && this.setRelease(release)
      }
      case 'meta.edit': {
        hostOnly()
        const next = { ...this.meta, legend: { ...this.meta.legend } }
        if (op.title !== undefined) next.title = str(op.title, 80, 'title') || next.title
        if (op.begins !== undefined) next.begins = str(op.begins, 120, 'beginning')
        if (op.ends !== undefined) next.ends = str(op.ends, 120, 'ending')
        for (const c of NOTE_COLORS) {
          const label = op.legend?.[c]
          if (label !== undefined) next.legend[c] = str(label, 30, 'colour name') || DEFAULT_LEGEND[c]
        }
        if (op.groups !== undefined) {
          if (!Array.isArray(op.groups) || op.groups.length > MAX_GROUPS) throw new Refused(`Keep it to ${MAX_GROUPS} groups.`)
          next.groups = op.groups.map((g) => ({ id: id(g?.id), name: str(g?.name, 40, 'group name') })).filter((g) => g.name)
        }
        if (op.agents !== undefined) next.agents = !!op.agents
        if (!next.agents) next.ask = null
        for (const key of REPORT_KEYS) {
          const words = op.report?.[key]
          if (words !== undefined) next.report = { ...next.report, [key]: prose(words, REPORT_NOTE_MAX, 'report text') }
        }
        return this.setMeta(next)
      }
      case 'speak': {
        const group = idOrNull(op.for)
        if (group && !this.meta.groups?.some((g) => g.id === group)) throw new Refused('That group was just removed. Pick another.')
        return this.setMeta({ ...this.meta, speaksFor: { ...this.meta.speaksFor, [who.id]: group } })
      }
      case 'focus': {
        hostOnly()
        const step = idOrNull(op.step)
        if (step && this.cards.get(step)?.kind !== 'step') throw new Refused('That step was just deleted.')
        const ask = op.ask == null ? null : this.rule(op.ask)
        if (ask && !(this.meta.agents && step && hasAgent(this.cards.get(step)!))) throw new Refused('An agent doesn’t do that step.')
        return this.setMeta({ ...this.meta, focus: step, ask })
      }
      default:
        throw new Refused('This page is out of date. Reload it.')
    }
  }

  private point(value: unknown, kind: Card['kind']): string {
    const text = str(value, 400, 'text')
    const { stop } = checkPoint(text, kind)
    if (stop) throw new Refused(stop)
    return text
  }

  private rule(value: unknown): Rule {
    const rule = RULES.find((r) => r.id === value)
    if (!rule) throw new Refused('That kind of agent rule isn’t valid.')
    return rule.id
  }

  /** Saved even if the layer was switched off a moment ago: what someone said is hidden, never lost. */
  private newRule(op: Extract<Op, { op: 'card.add' }>, cardId: string, text: string, who: Who): Card {
    const parent = id(op.parent)
    if (this.cards.get(parent)?.kind !== 'step') throw new Refused('That step was just deleted.')
    const rule = this.rule(op.rule)
    return {
      id: cardId, kind: 'rule', rule, text, color: 'yellow', parent, release: null,
      pos: this.last((c) => c.kind === 'rule' && c.parent === parent && c.rule === rule),
      personas: [], done: false, votes: [], authorId: who.id, authorName: who.name, createdAt: Date.now(),
    }
  }

  private color(value: unknown): NoteColor {
    if (!NOTE_COLORS.includes(value as NoteColor)) throw new Refused('That colour isn’t valid.')
    return value as NoteColor
  }

  private card(cardId: string): Card {
    const card = this.cards.get(cardId)
    if (!card) throw new Refused('Someone just deleted that sticky.')
    return card
  }

  private last(among: (c: Card) => boolean): number {
    let max = 0
    for (const c of this.cards.values()) if (among(c) && c.pos > max) max = c.pos
    return max + 1
  }

  /* ---- Storage ---- */

  private exists(itemId: string) {
    return this.ctx.storage.sql.exec('select 1 from item where id = ?', itemId).toArray().length > 0
  }
  private write(itemId: string, type: string, body: unknown) {
    this.ctx.storage.sql.exec(
      'insert into item (id, type, body) values (?, ?, ?) on conflict (id) do update set body = excluded.body, gone = 0',
      itemId, type, JSON.stringify(body),
    )
  }
  private bury(itemId: string) { this.ctx.storage.sql.exec('update item set gone = 1 where id = ?', itemId) }
  private dug<T>(itemId: string, type: string): T | null {
    const row = this.ctx.storage.sql.exec<{ body: string }>('select body from item where id = ? and type = ? and gone = 1', itemId, type).toArray()[0]
    return row ? JSON.parse(row.body) : null
  }
  private setCard(card: Card): Change {
    this.write(card.id, 'card', card)
    this.cards.set(card.id, card)
    return { set: 'card', card }
  }
  private setRelease(release: Release): Change {
    this.write(release.id, 'release', release)
    this.releases.set(release.id, release)
    return { set: 'release', release }
  }
  private setMeta(meta: Meta): Change {
    this.write('meta', 'meta', meta)
    this.meta = meta
    return { set: 'meta', meta }
  }

  /* ---- People ---- */

  private people(leaving?: WebSocket): Person[] {
    const seen = new Map<string, Person>()
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === leaving || ws.readyState !== WebSocket.OPEN) continue
      const who = ws.deserializeAttachment() as Who
      const person = seen.get(who.id) ?? { id: who.id, name: who.name, screens: [] }
      if (!person.screens.includes(who.screen)) person.screens.push(who.screen)
      seen.set(who.id, person)
    }
    return [...seen.values()]
  }
  private send(ws: WebSocket, message: ToClient) {
    try { ws.send(JSON.stringify(message)) } catch { /* it closed; it gets a fresh snapshot when it reconnects */ }
  }
  private broadcast(message: ToClient, except?: WebSocket) {
    const body = JSON.stringify(message)
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue
      try { ws.send(body) } catch { /* as above */ }
    }
  }
}
