/** The story map: what it holds, what people may do to it, and what the server sends back. */

export const NOTE_COLORS = ['yellow', 'green', 'pink', 'purple', 'sand'] as const
export type NoteColor = (typeof NOTE_COLORS)[number]

/**
 * persona: who the story is about. activity > step: the backbone. note: a detail under a step.
 * theme: what a set of notes adds up to, named by the room once the map is full.
 * rule: something agreed about the agent's part in a step. Only shown while the agent layer is on.
 */
export type CardKind = 'persona' | 'activity' | 'step' | 'note' | 'theme' | 'rule'

/** The agent layer: four things to agree for each step an AI agent does. */
export const RULES = [
  { id: 'goal', name: 'Goal', hint: 'What a good result looks like', ask: 'What does a good result look like?' },
  { id: 'guardrail', name: 'Guardrail', hint: 'What it must never do', ask: 'What must the agent never do?' },
  { id: 'handoff', name: 'Hand-off', hint: 'When a person takes over', ask: 'When does a person take over?' },
  { id: 'recovery', name: 'Recovery', hint: 'What to do when it goes wrong', ask: 'What should it do when something goes wrong?' },
] as const
export type Rule = (typeof RULES)[number]['id']
export const ruleOf = (id: Rule) => RULES.find((r) => r.id === id)!

export const WHO = ['person', 'agent', 'both'] as const
export type Who = (typeof WHO)[number]

/** How far an agent may go in a step. The most cautious is first, and is the default. */
export const MAY = [
  { id: 'prepare', name: 'Prepare', does: 'Agent prepares', means: 'It gets things ready. A person decides.' },
  { id: 'recommend', name: 'Recommend', does: 'Agent recommends', means: 'It suggests what to do. A person decides.' },
  { id: 'decide', name: 'Decide', does: 'Agent decides', means: 'It acts on its own, within the guardrails.' },
] as const
export type May = (typeof MAY)[number]['id']
export const mayOf = (step: Card) => MAY.find((m) => m.id === step.may) ?? MAY[0]
export const hasAgent = (step: Card) => step.who === 'agent' || step.who === 'both'

export interface Card {
  id: string
  kind: CardKind
  text: string
  color: NoteColor
  /** Step: its activity. Note and rule: its step. Null: not grouped yet, or waiting in the tray. */
  parent: string | null
  /** Notes only. Null: not in a release yet. */
  release: string | null
  /** Notes only. Missing until someone puts it in a theme. */
  theme?: string | null
  /** Rules only: which of the four it is. */
  rule?: Rule
  /** Steps only. Missing means a person, and the default for how far an agent may go. */
  who?: Who
  may?: May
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
  /** The agent layer. Missing or false: plain story mapping, and anything in the layer is kept but hidden. */
  agents?: boolean
  /** What the room is being asked about the step in focus. Read it through `asking`. */
  ask?: Rule | null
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
  | { op: 'card.add'; id: string; kind: CardKind; text: string; color?: NoteColor; parent?: string | null; release?: string | null; rule?: Rule }
  | { op: 'card.edit'; id: string; text?: string; color?: NoteColor; personas?: string[]; done?: boolean; rule?: Rule; who?: Who; may?: May }
  | { op: 'card.move'; id: string; parent: string | null; release: string | null; pos: number }
  | { op: 'card.sort'; id: string; theme: string | null }
  | { op: 'card.vote'; id: string; on: boolean }
  | { op: 'card.delete'; id: string }
  | { op: 'card.restore'; id: string }
  | { op: 'release.add'; id: string; name: string; outcome: string }
  | { op: 'release.edit'; id: string; name?: string; outcome?: string; pos?: number }
  | { op: 'release.delete'; id: string }
  | { op: 'release.restore'; id: string }
  | { op: 'meta.edit'; title?: string; begins?: string; ends?: string; legend?: Partial<Meta['legend']>; report?: Partial<ReportNotes>; groups?: Group[]; agents?: boolean }
  | { op: 'speak'; for: string | null }
  | { op: 'focus'; step: string | null; ask?: Rule | null }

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
  rules(step: string, rule: Rule): Card[]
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
    rules: (step, rule) => all.filter((c) => c.kind === 'rule' && c.parent === step && c.rule === rule),
    personas: all.filter((c) => c.kind === 'persona'),
    groups, steps, releases, tray, themes, cell,
    unsorted: notes.filter((n) => !sorted.has(n)),
  }
}

/** What the room still has to agree before an agent can start, in story order. */
export const agentGaps = (map: Layout) =>
  map.steps.filter(hasAgent).flatMap((step) => RULES.filter((r) => !map.rules(step.id, r.id).length).map((rule) => ({ step, rule })))

/** The question the room is being asked, if it still makes sense: the layer is on and an agent still does that step. */
export function asking(meta: Meta, cards: ReadonlyMap<string, Card>): { step: Card; rule: (typeof RULES)[number] } | null {
  const step = meta.agents && meta.ask && meta.focus ? cards.get(meta.focus) : undefined
  return step && hasAgent(step) ? { step, rule: ruleOf(meta.ask!) } : null
}

/** Who may change or delete a card's words: its author, or the host. Anyone may move, vote and tick. */
export const mayEdit = (card: Pick<Card, 'authorId'>, userId: string, host: boolean) => host || card.authorId === userId
