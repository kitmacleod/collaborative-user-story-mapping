import { describe, expect, it } from 'vitest'
import { checkPoint, splitPoints } from '../src/shared/points'
import { toPoints } from '../src/worker/speech'

describe('one point per sticky', () => {
  it.each([
    'Pick the child from saved profiles',
    'What if two people book the same slot?',
    'Search and filter the results',
    'Get a reminder by text, e.g. the day before',
    'Costs £2.50 per booking',
  ])('lets "%s" up', (text) => expect(checkPoint(text).stop).toBeNull())

  it.each([
    ['', /Nothing/],
    ['Calendar', /One word/],
    ['Pick a time. Get a text.', /2 points/],
    ['Pick a time and then get a text', /2 points/],
    ['Pick a time; pay online; get a text', /3 points/],
    ['Choose the clinic\nChoose the doctor', /2 points/],
    ['The parent who is in a hurry wants to find a slot that suits them before they have to go to work', /Too long/],
  ])('stops "%s"', (text, why) => expect(checkPoint(text).stop).toMatch(why))

  it('nudges, but does not stop, vague verbs in the backbone', () => {
    expect(checkPoint('Manage bookings', 'step')).toEqual({ stop: null, tip: expect.stringContaining('vague') })
  })

  it('splits speech into separate tidy notes that each pass', () => {
    const notes = splitPoints('Um, so the parent picks the child and then they see free slots. Also, get a text reminder.')
    expect(notes).toEqual(['The parent picks the child', 'They see free slots', 'Get a text reminder'])
    for (const n of notes) expect(checkPoint(n).stop).toBeNull()
  })
})

describe('splitting with the language model', () => {
  const said = 'pick a time and then get a text'
  const withModel = (run: () => Promise<unknown>) => ({ AI: { run } }) as any
  it('uses its notes', async () => {
    expect(await toPoints(withModel(async () => ({ response: { notes: ['pick a time.', 'get a text'] } })), said, 'note')).toEqual(['Pick a time', 'Get a text'])
  })
  it('falls back to the plain rules when it fails or answers nonsense', async () => {
    const plain = ['Pick a time', 'Get a text']
    expect(await toPoints(withModel(async () => { throw new Error('down') }), said, 'note')).toEqual(plain)
    expect(await toPoints(withModel(async () => ({ response: 'not json' })), said, 'note')).toEqual(plain)
    expect(await toPoints(withModel(async () => ({ response: { notes: [] } })), said, 'note')).toEqual(plain)
  })
  it('leaves one clean point in their own words, without asking the model', async () => {
    expect(await toPoints(withModel(async () => { throw new Error('should not be asked') }), 'see the next free slot', 'note')).toEqual(['See the next free slot'])
  })
})
