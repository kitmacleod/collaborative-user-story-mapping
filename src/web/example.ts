import type { NoteColor, Op } from '../shared/model'
import type { Live } from './live'

/** A small worked map: someone borrows a drill from a neighbourhood tool library. */
export function addExample(live: Live) {
  const id = () => crypto.randomUUID()
  const send = (op: Op) => void live.do(op)
  send({ op: 'meta.edit', begins: 'A shelf needs putting up', ends: 'The drill is back on its hook' })
  const borrower = id(), volunteer = id()
  send({ op: 'card.add', id: borrower, kind: 'persona', text: 'Priya, just moved in' })
  send({ op: 'card.add', id: volunteer, kind: 'persona', text: 'Volunteer in the tool shed' })
  const first = id(), later = id()
  send({ op: 'release.add', id: first, name: 'One street', outcome: 'Neighbours borrow instead of buying' })
  send({ op: 'release.add', id: later, name: 'Whole town', outcome: 'Tools come back on time without chasing' })
  const map: [string, string[], [string, [string, NoteColor, string | null][]][]][] = [
    ['Find the right tool', [borrower], [
      ['Say what the job is', [['Search by job, like “hang a shelf”', 'yellow', first], ['Ask a handy neighbour', 'green', later], ['Doesn’t know the tool’s name', 'pink', first]]],
      ['Choose a tool', [['Show which tools are in the shed', 'yellow', first], ['See how hard it is to use', 'yellow', later], ['Do we lend power saws?', 'purple', null]]],
    ]],
    ['Borrow it', [borrower, volunteer], [
      ['Reserve it for a day', [['Hold it until the shed closes', 'yellow', first], ['The last person still has it', 'pink', first], ['Swap days with a neighbour', 'green', later]]],
      ['Collect it from the shed', [['Tick off the parts together', 'yellow', first], ['The shed opens on Saturdays', 'sand', null]]],
    ]],
    ['Bring it back', [borrower, volunteer], [
      ['Return it', [['Remind them the evening before', 'yellow', first], ['Leave it in a locker', 'green', later]]],
      ['Check it still works', [['Report a broken part', 'pink', first], ['Show the next person it’s free', 'yellow', later]]],
    ]],
  ]
  for (const [text, personas, steps] of map) {
    const activity = id()
    send({ op: 'card.add', id: activity, kind: 'activity', text })
    send({ op: 'card.edit', id: activity, personas })
    for (const [stepText, notes] of steps) {
      const step = id()
      send({ op: 'card.add', id: step, kind: 'step', text: stepText, parent: activity })
      for (const [note, color, release] of notes) send({ op: 'card.add', id: id(), kind: 'note', text: note, color, parent: step, release })
    }
  }
}
