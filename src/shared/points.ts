import type { CardKind } from './model'

/**
 * The house rule: one clear, complete point per sticky.
 * Phone and server run the same check, so nothing gets onto the wall around it.
 */
export const MAX_WORDS = 15
export const MAX_CHARS = 100

export interface PointCheck {
  /** Why this can't go up yet. */
  stop: string | null
  /** Fine to post, but could be clearer. */
  tip: string | null
}

const ABBREVIATION = /\b(e\.g|i\.e|etc|vs|approx|no|dr|mr|mrs|ms|st)\.$/i
const VAGUE = /^(manage|process|handle|deal with|use|do|support)\b/i
const words = (s: string) => s.split(/\s+/).filter(Boolean)

function sentences(text: string): string[] {
  const out: string[] = []
  let from = 0
  for (const m of text.matchAll(/[.!?]+\s+/g)) {
    const end = m.index + m[0].length
    const piece = text.slice(from, end).trim()
    if (ABBREVIATION.test(piece)) continue
    out.push(piece)
    from = end
  }
  out.push(text.slice(from).trim())
  return out.filter(Boolean)
}

/** Joins that nearly always start a second point. A plain "and" often doesn't ("search and filter"). */
const JOIN = /\s*(?:[;\n•]+|,?\s+\b(?:and\s+then|and\s+also|and\s+after\s+that|after\s+that|then\s+also)\b|,\s*(?:then|also|and\s+they|and\s+we|and\s+it)\b)[,\s]*/i

const pieces = (text: string) =>
  text.split(/\n+/).flatMap(sentences).flatMap((s) => s.split(JOIN)).map((s) => s.trim()).filter(Boolean)

/** "If data is missing, then stop" is one rule for an agent, not two points. */
const IF_THEN = /(\b(?:if|when|whenever|once|unless)\b[^.;!?\n]*?),?\s+then\b,?/gi
const oneRule = (text: string, kind: CardKind) => (kind === 'rule' ? text.replace(IF_THEN, '$1,') : text)

const FILLER = /^(?:(?:um+|uh+|er+|erm|ah|oh|so|ok|okay|well|right|like|yeah|and|also|then|maybe|basically|i think|i guess|you know)\b[\s,]*)+/i
const HEDGE = /,?\s*\b(?:um+|uh+|erm|you know|i mean)\b,?/gi

/** Tidy one point: drop filler, capitalise, no full stop. */
export function tidy(raw: string): string {
  let s = raw.replace(HEDGE, ' ').replace(/\s+/g, ' ').trim()
  s = s.replace(FILLER, '').trim() || s
  s = s.replace(/[\s.,;:]+$/, '')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Split speech into one-point notes by its joins. Used when the language model isn't available. */
export const splitPoints = (text: string, kind: CardKind = 'note'): string[] => pieces(oneRule(text, kind)).map(tidy).filter((s) => /\p{L}|\p{N}/u.test(s))

export function checkPoint(raw: string, kind: CardKind = 'note'): PointCheck {
  const text = raw.trim()
  const no = (stop: string): PointCheck => ({ stop, tip: null })
  if (!text) return no('Nothing on this sticky yet.')
  const count = words(text).length
  if (kind === 'persona') {
    return text.length > 60 ? no('Keep it to a name and who they are.') : { stop: null, tip: null }
  }
  if (count < 2) return no('One word isn’t a full point. Say what happens.')
  const n = pieces(oneRule(text, kind)).length
  if (n > 1) return no(`That’s ${n} points. Put each one on its own sticky.`)
  if (count > MAX_WORDS || text.length > MAX_CHARS) return no(`Too long to read across a room. Keep it under ${MAX_WORDS + 1} words.`)
  if (kind === 'activity' || kind === 'step') {
    if (VAGUE.test(text)) return { stop: null, tip: `“${words(text)[0]}” is vague. What are they really doing?` }
    if (/^(the|a|an|our|my)\b/i.test(text)) return { stop: null, tip: 'Start with a verb: what does someone do here?' }
  }
  if (kind === 'rule' && /^(if|when|whenever|once|unless)\b/i.test(text)) return { stop: null, tip: null }
  if (/\s(and|or|plus|as well as)\s/i.test(text) && count > 7) return { stop: null, tip: 'Is this two points? If so, split it.' }
  return { stop: null, tip: null }
}
