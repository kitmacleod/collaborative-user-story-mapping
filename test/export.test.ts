import { expect, it } from 'vitest'
import { DEFAULT_LEGEND, type Card } from '../src/shared/model'
import { toCsv, toStorymapMd } from '../src/shared/export'

const card = (c: Partial<Card> & Pick<Card, 'id' | 'kind' | 'text'>): Card => ({
  color: 'yellow', parent: null, release: null, pos: 1, personas: [], done: false, votes: [], authorId: 'u', authorName: 'Sam', createdAt: 0, ...c,
})
const board = {
  meta: { title: 'Tool library', begins: 'A shelf needs putting up', ends: 'The drill is back', focus: null, legend: DEFAULT_LEGEND },
  releases: [{ id: 'r', name: 'One street', outcome: 'Neighbours borrow instead of buying', pos: 1 }],
  cards: [
    card({ id: 'p', kind: 'persona', text: 'New neighbour' }),
    card({ id: 'a', kind: 'activity', text: 'Borrow it', personas: ['p'] }),
    card({ id: 's', kind: 'step', text: 'Reserve a day', parent: 'a' }),
    card({ id: 'n1', kind: 'note', text: 'Hold it until closing', parent: 's', release: 'r' }),
    card({ id: 'n2', kind: 'note', text: 'Someone else has it', parent: 's', color: 'pink' }),
    card({ id: 'n3', kind: 'note', text: 'Who confirms it?', parent: 's', color: 'purple' }),
    card({ id: 'n4', kind: 'note', text: '=HYPERLINK("x")', parent: 'deleted-step' }),
  ],
}

it('writes the format the Story Mapping plugin reads', () => {
  const md = toStorymapMd(board, '2026-12-21')
  expect(md).toContain('Begins: A shelf needs putting up · Ends: The drill is back')
  expect(md).toContain('### Activity: Borrow it — New neighbour\n#### Step: Reserve a day\n- Hold it until closing [R1]\n- Someone else has it [recover]\n')
  expect(md).toContain('### R1: One street\n- **Target outcome:** Neighbours borrow instead of buying')
  expect(md).toContain('| D1 | Who confirms it? |')
  expect(md).toContain('## Not Placed Yet\n\n- =HYPERLINK')
})

it('writes a CSV that a spreadsheet won’t run as formulas', () => {
  const rows = toCsv(board).split('\r\n')
  expect(rows).toHaveLength(5)
  expect(rows[1]).toBe('"Borrow it","Reserve a day","One street","Hold it until closing","Detail","","0","","Sam"')
  expect(rows[4]).toContain(`"'=HYPERLINK(""x"")"`)
})
