import type { NoteColor, Op } from '../shared/model'
import type { Live } from './live'

/** A small worked map: a parent books a clinic visit. */
export function addExample(live: Live) {
  const id = () => crypto.randomUUID()
  const send = (op: Op) => void live.do(op)
  send({ op: 'meta.edit', begins: 'A child wakes up ill', ends: 'The child has been seen' })
  const parent = id(), desk = id()
  send({ op: 'card.add', id: parent, kind: 'persona', text: 'Dee, a busy parent' })
  send({ op: 'card.add', id: desk, kind: 'persona', text: 'Front desk staff' })
  const first = id(), later = id()
  send({ op: 'release.add', id: first, name: 'One clinic', outcome: 'Parents book without phoning' })
  send({ op: 'release.add', id: later, name: 'Every clinic', outcome: 'Fewer missed visits' })
  const map: [string, string[], [string, [string, NoteColor, string | null][]][]][] = [
    ['Decide to see someone', [parent], [
      ['Describe the symptoms', [['Pick from common symptoms', 'yellow', first], ['Add a photo', 'green', later], ['Parent isn’t sure it’s serious', 'pink', later]]],
      ['Check if a visit is needed', [['Show when to call an ambulance', 'yellow', first], ['Who signs off the advice?', 'purple', null]]],
    ]],
    ['Book a visit', [parent], [
      ['Choose the child', [['Remember children from last time', 'yellow', first], ['Book two children together', 'green', later]]],
      ['Pick a time', [['See today’s free slots', 'yellow', first], ['Someone else takes the slot', 'pink', first], ['Filter by doctor', 'yellow', later], ['Most bookings are before 9am', 'sand', null]]],
      ['Get a confirmation', [['Receive a text straight away', 'yellow', first], ['Add it to a calendar', 'yellow', later]]],
    ]],
    ['Come to the clinic', [parent, desk], [
      ['Arrive and check in', [['Tell the desk you’re here', 'yellow', first], ['Check in from the car park', 'green', later]]],
      ['See the doctor', [['Doctor reads the symptoms first', 'yellow', first]]],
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
