import { expect, it } from 'vitest'
import { DEFAULT_LEGEND, type Card } from '../src/shared/model'
import { toReport, type Report, type Span } from '../src/shared/report'

const card = (c: Partial<Card> & Pick<Card, 'id' | 'kind' | 'text'>): Card => ({
  color: 'yellow', parent: null, release: null, pos: 1, personas: [], done: false, votes: [], authorId: 'u1', authorName: 'Sam Secret', createdAt: Date.UTC(2026, 11, 3, 12), ...c,
})
const meta = { title: 'Tool library', begins: 'A shelf needs putting up', ends: 'The drill is back', focus: null, legend: DEFAULT_LEGEND }
const releases = [{ id: 'r', name: 'One street', outcome: 'Neighbours borrow instead of buying', pos: 1 }]
const cards = [
  card({ id: 'a', kind: 'activity', text: 'Borrow it' }),
  card({ id: 's1', kind: 'step', text: 'Reserve a day', parent: 'a', pos: 1 }),
  card({ id: 's2', kind: 'step', text: 'Collect it', parent: 'a', pos: 2 }),
  card({ id: 'n1', kind: 'note', text: 'Hold it until closing', parent: 's1', release: 'r', votes: ['u1'] }),
  card({ id: 'n2', kind: 'note', text: 'Someone else has it', parent: 's1', color: 'pink', votes: ['u1', 'u2', 'u3'], authorId: 'u2' }),
  card({ id: 'n3', kind: 'note', text: 'Who confirms it?', parent: 'deleted-step', color: 'purple' }),
]
const now = Date.UTC(2026, 11, 22, 12)
const say = (spans: Span[]) => spans.map((s) => (typeof s === 'string' ? s : 'bold' in s ? s.bold : `[${s.ref}]`)).join('')
const plain = (r: Report) => r.blocks.map((b) =>
  b.is === 'heading' ? `# ${b.text}` : b.is === 'text' ? say(b.spans) : b.is === 'list' ? b.items.map(say).join('\n') : [b.caption, ...b.rows.map((row) => row.map(say).join(' | '))].join('\n')).join('\n')

it('points each claim at its evidence', () => {
  const text = plain(toReport({ meta, cards, releases }, now))
  expect(text).toContain('Most votes: “Someone else has it” [2], chosen by 3 of 3 voters; “Hold it until closing” [1], 1.')
  expect(text).toContain('2 | Someone else has it | Reserve a day | What goes wrong | – | 3')
  expect(text).toContain('One street has no notes for 1 step: “Collect it”.')
  expect(text).toContain('1 step has no notes: “Collect it”.')
  expect(text).toContain('1 note was never placed under a step.')
  expect(text).toContain('on 3 December 2026')
})

it('lists every note once in the appendix, and only points at notes that are there', () => {
  const { blocks } = toReport({ meta, cards, releases }, now)
  const listed = blocks.flatMap((b) => (b.is === 'table' && b.numbered ? b.rows.map((r) => r[0]![0]) : []))
  expect(listed).toEqual(['1', '2', '3'])
  const refs = blocks.flatMap((b) => (b.is === 'text' ? b.spans : b.is === 'list' ? b.items.flat() : b.is === 'table' ? b.rows.flat(2) : [])).filter((s) => typeof s === 'object' && 'ref' in s)
  expect(refs.length).toBeGreaterThan(2)
  for (const s of refs) expect(listed).toContain(String((s as { ref: number }).ref))
})

it('leaves out who wrote what', () => {
  expect(JSON.stringify(toReport({ meta, cards, releases }, now))).not.toContain('Sam Secret')
})

it('uses the host’s words where given, and leaves those sections out otherwise', () => {
  expect(plain(toReport({ meta, cards, releases }, now))).not.toMatch(/# Why we held|# What happens next/)
  const text = plain(toReport({ meta: { ...meta, report: { message: 'Start with holds.', next: '- Ana tries it by May\n- Bo reports back' } }, cards, releases }, now))
  expect(text).toContain('# Summary\nStart with holds.')
  expect(text).toContain('# What happens next\nAna tries it by May\nBo reports back')
})

it('doesn’t name a winner when many tie, and says when the list is cut', () => {
  const tied = Array.from({ length: 10 }, (_, i) => card({ id: `t${i}`, kind: 'note', text: `Option ${i}`, parent: 's1', pos: i, votes: ['u1'] }))
  const text = plain(toReport({ meta, cards: [...cards.slice(0, 3), ...tied], releases }, now))
  expect(text).toContain('No clear favourite: 10 items share the highest count, 1 vote each.')
  expect(text).toContain('2 more items had the same number of votes')
})

it('uses renamed colours, and copes with an empty map', () => {
  const legend = { ...DEFAULT_LEGEND, pink: 'Cost' }
  expect(plain(toReport({ meta: { ...meta, legend }, cards, releases }, now))).toContain('# Cost (1)')
  expect(plain(toReport({ meta: { ...meta, begins: '', ends: '' }, cards: [], releases: [] }, now))).toContain('There are no notes on the map yet.')
})

/* Five volunteers, four landowners and one regulator. */
const groups = [{ id: 'gv', name: 'Volunteers' }, { id: 'gl', name: 'Landowners' }, { id: 'gr', name: 'Regulator' }]
const speaksFor = { v1: 'gv', v2: 'gv', v3: 'gv', v4: 'gv', v5: 'gv', l1: 'gl', l2: 'gl', l3: 'gl', l4: 'gl', r1: 'gr' }
const themed = [
  ...cards.slice(0, 3).map((c) => ({ ...c, authorId: 'v1' })),
  card({ id: 'T1', kind: 'theme', text: 'People feel unsafe alone', authorId: 'v1', votes: ['v1', 'l1', 'r1'] }),
  card({ id: 'T2', kind: 'theme', text: 'Access has to be agreed', authorId: 'v1', votes: ['l1'] }),
  ...['v1', 'v2', 'v3', 'v4', 'l1'].map((who, i) => card({ id: `a${i}`, kind: 'note', text: `Alone ${i}`, parent: 's1', pos: i, authorId: who, theme: 'T1' })),
  ...['l2', 'l2', 'l2', 'v5', 'r1', 'l3', 'l4'].map((who, i) => card({ id: `b${i}`, kind: 'note', text: `Access ${i}`, parent: 's2', pos: i, authorId: who, theme: i > 4 ? null : 'T2' })),
]

it('says when a theme stood out for a group, counting people and not notes', () => {
  const text = plain(toReport({ meta: { ...meta, groups, speaksFor }, cards: themed, releases }, now))
  expect(text).toContain('sorted 10 of 12 notes into 2 themes')
  expect(text).toContain('Themes. Most votes: “People feel unsafe alone”, chosen by 3 of 3 voters; “Access has to be agreed”, 1.')
  expect(text).toContain('Stood out for Volunteers. 4 of 5 raised it, against 1 of the other 5.')
  expect(text).toContain('Access has to be agreed | Volunteers 1 of 5; Landowners 1 of 4; Others 1 of 1 | 5 | 1') // three notes from one landowner count once
  expect(text).not.toContain('Stood out for Landowners')
  expect(text).not.toContain('Top notes') // votes on themes are kept apart
})

it('never names a group small enough to point at someone', () => {
  const text = plain(toReport({ meta: { ...meta, groups, speaksFor }, cards: themed, releases }, now))
  expect(text).not.toContain('Regulator')
  expect(text).toContain('Others | 1')
})

it('shows groups without themes, and themes without groups', () => {
  const noThemes = themed.filter((c) => c.kind !== 'theme')
  expect(plain(toReport({ meta: { ...meta, groups, speaksFor }, cards: noThemes, releases }, now))).toContain('# What each group raised\n# Volunteers (5 notes)')
  const text = plain(toReport({ meta, cards: themed, releases }, now))
  expect(text).toContain('People feel unsafe alone | 5 | 5 | 3')
  expect(text).not.toMatch(/Others|Volunteers/)
})

it('keeps agent rules out of the evidence, and says where they are', () => {
  const rule = card({ id: 'g', kind: 'rule', rule: 'guardrail', text: 'Never double-book', parent: 's1', authorId: 'u9' })
  const before = plain(toReport({ meta, cards, releases }, now))
  expect(plain(toReport({ meta, cards: [...cards, rule], releases }, now))).toBe(before)
  const on = plain(toReport({ meta: { ...meta, agents: true }, cards: [...cards, rule], releases }, now))
  expect(on).not.toContain('double-book')
  expect(on).toContain('rules for an AI agent')
})
