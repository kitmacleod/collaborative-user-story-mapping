/** The story map: what it holds, what people may do to it, and what the server sends back. */

export const NOTE_COLORS = ['yellow', 'green', 'pink', 'purple', 'sand'] as const
export type NoteColor = (typeof NOTE_COLORS)[number]

/**
 * persona: who the story is about. activity > step: the backbone. note: a detail under a step.
 * theme: what a set of notes adds up to, named by the room once the map is full.
 */
export type CardKind = 'persona' | 'activity' | 'step' | 'note' | 'theme'

export interface Card {
  id: string
  kind: CardKind
  text: string
  color: NoteColor
  /** Step: its activity. Note: its step. Null: not grouped yet, or waiting in the tray. */
  parent: string | null
  /** Notes only. Null: not in a release yet. */
  release: string | null
  /** Notes only. Missing until someone puts it in a theme. */
  theme?: string | null
  pos: number
  /** Activities only: ids of the personas who do it. */
  personas: string[]
  done: boolean
  votes: string[]
  authorId: string
  authorName: string
  createdAt: number
}

export interface Release {
  id: string
  name: string
  /** What people will be able to do, and how they benefit. */
  outcome: string
  pos: number
}

export interface Meta {
  title: string
  begins: string
  ends: string
  /** The step the room is talking about. Phones follow it. */
  focus: string | null
  legend: Record<NoteColor, string>
  /** The groups people speak for in the room, such as landowners. Not the same as the personas in the story. */
  groups?: Group[]
  /** Which group each person chose. Null: they'd rather not say. Missing: not asked yet. */
  speaksFor?: Record<string, string | null>
  /** The host's own words for the workshop report. Missing on maps nobody has written a report for. */
  report?: Partial<ReportNotes>
}

export interface Group { id: string; name: string }
export const MAX_GROUPS = 8

export const REPORT_NOTE_MAX = 1500
export interface ReportNotes {
  /** What readers should take away. */
  message: string
  purpose: string
  /** One action per line. */
  next: string
  /** Who took part and how, for the appendix. */
  setting: string
}

export const DEFAULT_LEGEND: Meta['legend'] = {
  yellow: 'Detail',
  green: 'Idea or option',
  pink: 'What goes wrong',
  purple: 'Question',
  sand: 'Fact we know',
}

/** Each person has this many for the map, and as many again for the themes. */
export const VOTES_EACH = 5
export const MAX_CARDS = 3000

export type Op =
  | { op: 'card.add'; id: string; kind: CardKind; text: string; color?: NoteColor; parent?: string | null; release?: string | null }
  | { op: 'card.edit'; id: string; text?: string; color?: NoteColor; personas?: string[]; done?: boolean }
  | { op: 'card.move'; id: string; parent: string | null; release: string | null; pos: number }
  | { op: 'card.sort'; id: string; theme: string | null }
  | { op: 'card.vote'; id: string; on: boolean }
  | { op: 'card.delete'; id: string }
  | { op: 'card.restore'; id: string }
  | { op: 'release.add'; id: string; name: string; outcome: string }
  | { op: 'release.edit'; id: string; name?: string; outcome?: string; pos?: number }
  | { op: 'release.delete'; id: string }
  | { op: 'release.restore'; id: string }
  | { op: 'meta.edit'; title?: string; begins?: string; ends?: string; legend?: Partial<Meta['legend']>; report?: Partial<ReportNotes>; groups?: Group[] }
  | { op: 'speak'; for: string | null }
  | { op: 'focus'; step: string | null }

export type Change =
  | { set: 'card'; card: Card }
  | { set: 'card.gone'; id: string }
  | { set: 'release'; release: Release }
  | { set: 'release.gone'; id: string }
  | { set: 'meta'; meta: Meta }

export type Screen = 'phone' | 'wall'
export interface Person { id: string; name: string; screens: Screen[] }

export type ToServer = { ref: string; op: Op }
export type ToClient =
  | { t: 'snapshot'; meta: Meta; cards: Card[]; releases: Release[]; people: Person[]; me: string; host: boolean }
  | { t: 'change'; change: Change; ref?: string; by: string }
  | { t: 'ok'; ref: string }
  | { t: 'refused'; ref: string; why: string }
  | { t: 'people'; people: Person[] }

export const byPos = <T extends { pos: number; id: string }>(a: T, b: T) => a.pos - b.pos || (a.id < b.id ? -1 : 1)

/**
 * The map laid out left to right. Deleting a step, activity or release leaves its
 * children pointing at something missing; they show as loose, so undo puts them back.
 */
export interface Layout {
  personas: Card[]
  groups: { activity: Card | null; steps: Card[] }[]
  steps: Card[]
  releases: Release[]
  tray: Card[]
  themes: { theme: Card; notes: Card[] }[]
  /** Notes in no theme, in story order. */
  unsorted: Card[]
  cell(step: string, release: string | null): Card[]
}

export function layout(cards: Iterable<Card>, releaseList: Iterable<Release>): Layout {
  const all = [...cards].sort(byPos)
  const releases = [...releaseList].sort(byPos)
  const releaseIds = new Set(releases.map((r) => r.id))
  const activities = all.filter((c) => c.kind === 'activity')
  const activityIds = new Set(activities.map((a) => a.id))
  const allSteps = all.filter((c) => c.kind === 'step')
  const groups: Layout['groups'] = activities.map((activity) => ({
    activity,
    steps: allSteps.filter((s) => s.parent === activity.id),
  }))
  const loose = allSteps.filter((s) => !s.parent || !activityIds.has(s.parent))
  if (loose.length) groups.push({ activity: null, steps: loose })
  const steps = groups.flatMap((g) => g.steps)
  const stepIds = new Set(steps.map((s) => s.id))
  const cells = new Map<string, Card[]>()
  const tray: Card[] = []
  for (const c of all) {
    if (c.kind !== 'note') continue
    if (!c.parent || !stepIds.has(c.parent)) { tray.push(c); continue }
    const key = `${c.parent}|${c.release && releaseIds.has(c.release) ? c.release : ''}`
    const list = cells.get(key)
    if (list) list.push(c)
    else cells.set(key, [c])
  }
  const cell = (step: string, release: string | null) => cells.get(`${step}|${release ?? ''}`) ?? []
  const notes = [...steps.flatMap((s) => [...releases, null].flatMap((r) => cell(s.id, r?.id ?? null))), ...tray]
  const themes = all.filter((c) => c.kind === 'theme').map((theme) => ({ theme, notes: notes.filter((n) => n.theme === theme.id) }))
  const sorted = new Set(themes.flatMap((t) => t.notes))
  return {
    personas: all.filter((c) => c.kind === 'persona'),
    groups, steps, releases, tray, themes, cell,
    unsorted: notes.filter((n) => !sorted.has(n)),
  }
}

/** Who may change or delete a card's words: its author, or the host. Anyone may move, vote and tick. */
export const mayEdit = (card: Pick<Card, 'authorId'>, userId: string, host: boolean) => host || card.authorId === userId
