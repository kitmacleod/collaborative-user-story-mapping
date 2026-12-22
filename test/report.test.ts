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
