import { expect, it } from 'vitest'
import { DEFAULT_LEGEND, type Card } from '../src/shared/model'
import { toCsv, toStorymapMd } from '../src/shared/export'

const card = (c: Partial<Card> & Pick<Card, 'id' | 'kind' | 'text'>): Card => ({
  color: 'yellow', parent: null, release: null, pos: 1, personas: [], done: false, votes: [], authorId: 'u', authorName: 'Sam', createdAt: 0, ...c,
})
const board = {
  meta: { title: 'Booking', begins: 'Child is ill', ends: 'Child is seen', focus: null, legend: DEFAULT_LEGEND },
  releases: [{ id: 'r', name: 'First clinic', outcome: 'Parents book without calling', pos: 1 }],
  cards: [
    card({ id: 'p', kind: 'persona', text: 'Busy parent' }),
    card({ id: 'a', kind: 'activity', text: 'Book a visit', personas: ['p'] }),
    card({ id: 's', kind: 'step', text: 'Pick a time', parent: 'a' }),
    card({ id: 'n1', kind: 'note', text: 'See free slots', parent: 's', release: 'r' }),
    card({ id: 'n2', kind: 'note', text: 'Slot has just gone', parent: 's', color: 'pink' }),
    card({ id: 'n3', kind: 'note', text: 'Who confirms it?', parent: 's', color: 'purple' }),
    card({ id: 'n4', kind: 'note', text: '=HYPERLINK("x")', parent: 'deleted-step' }),
  ],
}

it('writes the format the Story Mapping plugin reads', () => {
  const md = toStorymapMd(board, '2026-12-21')
  expect(md).toContain('Begins: Child is ill · Ends: Child is seen')
  expect(md).toContain('### Activity: Book a visit — Busy parent\n#### Step: Pick a time\n- See free slots [R1]\n- Slot has just gone [recover]\n')
  expect(md).toContain('### R1: First clinic\n- **Target outcome:** Parents book without calling')
  expect(md).toContain('| D1 | Who confirms it? |')
  expect(md).toContain('## Not Placed Yet\n\n- =HYPERLINK')
})

it('writes a CSV that a spreadsheet won’t run as formulas', () => {
  const rows = toCsv(board).split('\r\n')
  expect(rows).toHaveLength(5)
  expect(rows[1]).toBe('"Book a visit","Pick a time","First clinic","See free slots","Detail","0","","Sam"')
  expect(rows[4]).toContain(`"'=HYPERLINK(""x"")"`)
})
