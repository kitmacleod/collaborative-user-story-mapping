import { DEFAULT_LEGEND, layout, NOTE_COLORS, VOTES_EACH, type Card, type NoteColor, type ReportNotes } from './model'
import type { Board } from './export'

/**
 * A short report drafted from the map, with the evidence in appendices.
 * Everything here is counted or quoted from the map. No language model is involved, so it can't
 * invent a finding. What the workshop means is left for the host to write (`meta.report`).
 */

/** Plain text, bold text, or a pointer to a numbered note in Appendix B. */
export type Span = string | { bold: string } | { ref: number }
export type Block =
  | { is: 'heading'; level: 1 | 2; text: string; newPage?: boolean }
  | { is: 'text'; spans: Span[] }
  | { is: 'list'; items: Span[][] }
  /** `widths` are shares of the page. In a `numbered` table, the first column holds the note numbers that refs point to. */
  | { is: 'table'; caption: string; head: string[]; widths: number[]; rows: Span[][][]; numbered?: boolean }
export interface Report { title: string; subtitle: string; blocks: Block[] }

export const REPORT_FIELDS: { key: keyof ReportNotes; ask: string; hint: string }[] = [
  { key: 'message', ask: 'What should readers take away?', hint: 'One or two sentences. This opens the summary.' },
  { key: 'purpose', ask: 'Why did you hold the workshop?', hint: 'The decision or problem it was meant to help with.' },
  { key: 'next', ask: 'What happens next?', hint: 'One action per line, with who and by when.' },
  { key: 'setting', ask: 'Who took part, and how?', hint: 'How people were chosen, who was missing, how long it took, and how they agreed to take part. Describe roles, not names.' },
]

/** Enough to show the pattern while the main report stays at two or three pages. */
const SHOWN = 5
/** Notes quoted under each theme. */
const QUOTED = 3
/** A group with fewer people than this is counted under "Others", so no one person can be picked out. */
export const SMALLEST_GROUP = 3
/** Order for the findings. Plain details (yellow) are counted in the story and listed in Appendix B. */
const FINDINGS: NoteColor[] = ['pink', 'sand', 'green', 'purple']

/** Headings that read better than the short names on the screen. A renamed colour keeps the host's name. */
const TITLES: Partial<Record<NoteColor, string>> = { sand: 'Facts people gave', green: 'Ideas and options', purple: 'Open questions' }

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`
const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)
const quote = (s: string) => `“${s}”`
const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`)
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const paragraphs = (s = '') => s.split(/\n+/).map((x) => x.trim()).filter(Boolean)

export function toReport({ meta, cards, releases }: Board, now = Date.now()): Report {
  const all = [...cards].filter((c) => c.kind !== 'rule')
  const map = layout(all, releases)
  const mine = meta.report ?? {}
  const title = (c: NoteColor) => (meta.legend[c] === DEFAULT_LEGEND[c] && TITLES[c]) || meta.legend[c]
  const lanes = [...map.releases, null]

  /* Number the notes in story order, so every claim can point at its evidence. */
  const placed = map.steps.flatMap((step) => lanes.flatMap((r) => map.cell(step.id, r?.id ?? null).map((card) => ({ card, step, release: r }))))
  const notes = [...placed, ...map.tray.map((card) => ({ card, step: null, release: null }))]
  const number = new Map(notes.map(({ card }, i) => [card.id, i + 1]))
  const stepOf = new Map(notes.map(({ card, step }) => [card.id, step?.text ?? 'Not placed']))
  const cite = (c: Card): Span[] => (number.has(c.id) ? [' ', { ref: number.get(c.id)! }] : [` (${c.kind})`])

  /* Themes have votes of their own, so the two are never added together. */
  const onMap = all.filter((c) => c.kind !== 'theme')
  const voters = new Set(onMap.flatMap((c) => c.votes)).size
  const votes = onMap.reduce((n, c) => n + c.votes.length, 0)
  const everyone = new Set(all.flatMap((c) => [c.authorId, ...c.votes]))
  const people = everyone.size
  const inOrder = [...map.groups.flatMap((g) => [...(g.activity ? [g.activity] : []), ...g.steps]), ...map.personas, ...notes.map((n) => n.card)]
  const ranked = inOrder.filter((c) => c.votes.length).sort((a, b) => b.votes.length - a.votes.length)

  /* ---- Perspectives: which group each person spoke for ---- */
  const sizes = (meta.groups ?? []).map((g) => ({ ...g, people: [...everyone].filter((id) => meta.speaksFor?.[id] === g.id).length }))
  const named = sizes.filter((g) => g.people >= SMALLEST_GROUP)
  const groupOf = (personId: string) => named.find((g) => g.id === meta.speaksFor?.[personId])
  const others = people - named.reduce((n, g) => n + g.people, 0)
  const from = (c: Card) => groupOf(c.authorId)?.name ?? 'Others'

  /* ---- Themes the room made, the most supported first ---- */
  const themes = map.themes.filter((t) => t.notes.length).map(({ theme, notes: inside }) => {
    const raisers = [...new Set(inside.map((c) => c.authorId))]
    const byGroup = named.map((g) => ({ ...g, raised: raisers.filter((id) => groupOf(id)?.id === g.id).length }))
    // A group stands out when at least three of its people raised a theme, at twice the rate of everyone else.
    const strong = byGroup.filter((g) => {
      const rest = people - g.people
      return rest > 0 && g.raised >= SMALLEST_GROUP && g.raised / g.people >= 2 * ((raisers.length - g.raised) / rest)
    })
    const shared = byGroup.length > 1 && byGroup.every((g) => g.raised >= g.people / 2)
    return { theme, notes: inside, raisers: raisers.length, byGroup, strong, shared, others: raisers.length - byGroup.reduce((n, g) => n + g.raised, 0) }
  }).sort((a, b) => b.theme.votes.length - a.theme.votes.length || b.raisers - a.raisers)
  const themeVoters = new Set(themes.flatMap((t) => t.theme.votes)).size
  type Theme = (typeof themes)[number]
  const against = (t: Theme, g: Theme['strong'][number], did = '') => `${g.raised} of ${g.people}${did}, against ${t.raisers - g.raised} of the other ${people - g.people}`

  const blocks: Block[] = []
  const heading = (level: 1 | 2, text: string, newPage?: boolean) => blocks.push({ is: 'heading', level, text, newPage })
  const text = (...spans: Span[]) => blocks.push({ is: 'text', spans })
  const bullets = (items: Span[][]) => { if (items.length) blocks.push({ is: 'list', items }) }
  let tables = 0
  const table = (caption: string, head: string[], widths: number[], rows: Span[][][], numbered?: boolean) =>
    blocks.push({ is: 'table', caption: `Table ${++tables}. ${caption}`, head, widths, rows, numbered })

  /* ---- Summary ---- */
  heading(1, 'Summary')
  for (const p of paragraphs(mine.message)) text(p)
  const summary: Span[][] = []
  const span = meta.begins && meta.ends ? ` It runs from ${quote(meta.begins)} to ${quote(meta.ends)}.` : ''
  const activities = map.groups.filter((g) => g.activity).length
  summary.push([
    { bold: 'The story. ' },
    `${many(people, 'person', 'people')} mapped ${activities ? `${many(activities, 'activity', 'activities')} and ` : ''}${many(map.steps.length, 'step')}, with ${many(notes.length, 'note')}.${span}`,
  ])
  /** Up to three, but never part of a tie: only those clearly ahead of the fourth. */
  const leaders = (cards: Card[], from: number, plural: string): Span[] => {
    const best = cards[0]!.votes.length
    const lead = cards.slice(0, 3).filter((c) => c.votes.length > (cards[3]?.votes.length ?? 0))
    if (!lead.length) return [`No clear favourite: ${cards.filter((c) => c.votes.length === best).length} ${plural} share the highest count, ${many(best, 'vote')} each.`]
    return ['Most votes: ', ...lead.flatMap((c, i): Span[] => [i ? '; ' : '', quote(c.text), ...(c.kind === 'theme' ? [] : cite(c)), i ? `, ${c.votes.length}` : `, chosen by ${c.votes.length} of ${many(from, 'voter')}`]), '.']
  }
  if (themes.length) {
    const backed = themes.map((t) => t.theme).filter((t) => t.votes.length)
    summary.push([{ bold: 'Themes. ' }, ...(backed.length ? leaders(backed, themeVoters, 'themes') : [`The group found ${themes.length}: ${list(themes.slice(0, SHOWN).map((t) => quote(t.theme.text)))}${themes.length > SHOWN ? ', with more below' : ''}.`])])
    const strong = themes.filter((t) => t.strong.length).slice(0, 2)
    if (strong.length) summary.push([{ bold: 'Perspectives. ' }, strong.flatMap((t) => t.strong.map((g) => `${g.name} raised ${quote(t.theme.text)} the most: ${against(t, g)}.`)).join(' ')])
  }
  if (ranked.length) summary.push([{ bold: themes.length ? 'Top notes. ' : 'Priorities. ' }, ...leaders(ranked, voters, 'items')])
  const first = map.releases[0]
  if (first) summary.push([{ bold: 'First release. ' }, first.outcome ? sentence(`${first.name}: ${first.outcome}`) : `${first.name}. No outcome was agreed for it.`])
  const asked = notes.filter((n) => n.card.color === 'purple').map((n) => n.card).sort((a, b) => b.votes.length - a.votes.length)
  if (asked.length) summary.push([{ bold: `${title('purple')}. ` }, `${asked.length === 1 ? 'One' : `${asked.length}, including`}${asked.length === 1 ? ':' : ''} ${quote(asked[0]!.text)}`, ...cite(asked[0]!), '.'])
  bullets(summary)

  const purpose = paragraphs(mine.purpose)
  if (purpose.length) { heading(1, 'Why we held the workshop'); for (const p of purpose) text(p) }

  /* ---- The story ---- */
  if (map.steps.length || activities) {
    heading(1, 'The story')
    const unlinked = map.personas.filter((p) => !map.groups.some((g) => g.activity?.personas.includes(p.id)))
    if (unlinked.length) text(`On the map, but not linked to an activity: ${unlinked.map((p) => p.text).join('; ')}.`)
    table('The story from start to finish', ['Activity', 'Who', 'Steps, in order', 'Notes'], [20, 32, 38, 10], map.groups.map((g) => [
      [g.activity?.text ?? 'Not grouped'],
      [(g.activity?.personas ?? []).map((id) => map.personas.find((p) => p.id === id)?.text).filter(Boolean).join('; ') || '–'],
      [g.steps.map((s, i) => `${i + 1}. ${s.text}`).join('; ') || 'None yet'],
      [String(placed.filter((n) => g.steps.includes(n.step)).length)],
    ]))
  }

  /* ---- Themes, and who raised them ---- */
  const sorted = themes.reduce((n, t) => n + t.notes.length, 0)
  if (themes.length) {
    heading(1, 'Themes')
    text(`The people in the workshop sorted ${sorted} of ${many(notes.length, 'note')} into ${many(themes.length, 'theme')} and named each one.${themeVoters ? ` ${many(themeVoters, 'person', 'people')} then voted, each for up to ${VOTES_EACH} themes.` : ''}`)
    table(named.length ? 'Themes, and how many people in each group raised them' : 'Themes', ['Theme', named.length ? 'Raised by' : 'People', 'Notes', 'Votes'], named.length ? [42, 38, 10, 10] : [70, 10, 10, 10],
      themes.map((t) => [
        [t.theme.text],
        [named.length ? [...t.byGroup.map((g) => `${g.name} ${g.raised} of ${g.people}`), ...(others ? [`Others ${t.others} of ${others}`] : [])].join('; ') : String(t.raisers)],
        [String(t.notes.length)], [String(t.theme.votes.length)],
      ]))
    for (const t of themes.slice(0, SHOWN)) {
      heading(2, t.theme.text)
      for (const g of t.strong) text({ bold: `Stood out for ${g.name}. ` }, `${against(t, g, ' raised it')}.`)
      if (t.shared && !t.strong.length) text({ bold: 'Shared across groups. ' }, 'At least half of each named group raised it.')
      const best = [...t.notes].sort((a, b) => b.votes.length - a.votes.length).slice(0, QUOTED)
      bullets(best.map((c) => [c.text, ...cite(c), ...(named.length ? [` – ${from(c)}`] : [])]))
      if (t.notes.length > QUOTED) text(`${t.notes.length - QUOTED} more in Appendix C.`)
    }
    if (themes.length > SHOWN) text(`The notes for the other ${many(themes.length - SHOWN, 'theme')} are in Appendix C.`)
  }

  /* ---- Votes ---- */
  // Themes take over from single notes as the priorities; the votes on notes are still in the summary and appendices.
  if (!themes.length) heading(1, 'What people prioritised')
  if (!themes.length && ranked.length) {
    let shown = Math.min(SHOWN, ranked.length)
    while (shown < SHOWN + 3 && ranked[shown]?.votes.length === ranked[shown - 1]!.votes.length) shown++
    const tied = ranked.slice(shown).filter((c) => c.votes.length === ranked[shown - 1]!.votes.length).length
    text(`${many(voters, 'person', 'people')} cast ${many(votes, 'vote')}. Each could choose up to ${VOTES_EACH} items.${tied ? ` ${many(tied, 'more item')} had the same number of votes as the last one shown.` : ''}`)
    table('Items with the most votes', ['Item', 'Step', 'Kind', 'Votes'], [46, 26, 18, 10], ranked.slice(0, shown).map((c) => [
      [c.text, ...(number.has(c.id) ? cite(c) : [])],
      [stepOf.get(c.id) ?? '–'],
      [number.has(c.id) ? meta.legend[c.color] : c.kind === 'persona' ? 'Person' : c.kind === 'step' ? 'Step' : 'Activity'],
      [String(c.votes.length)],
    ]))
  } else if (!themes.length) text('Nobody voted, so this report does not rank anything.')

  /* ---- Findings, by kind of note ---- */
  // Once the room has made themes, those are the findings. Questions still need an answer either way.
  const found = (themes.length ? (['purple'] as NoteColor[]) : FINDINGS).map((color) => ({ color, notes: notes.filter((n) => n.card.color === color) })).filter((f) => f.notes.length)
  if (found.length) {
    if (!themes.length) heading(1, 'What people said')
    if (!themes.length) text(`These are the notes as people wrote them. Each list has up to ${SHOWN}: those with the most votes first, then in story order.`)
    for (const { color, notes: kind } of found) {
      heading(themes.length ? 1 : 2, `${title(color)} (${kind.length})`)
      const best = [...kind].sort((a, b) => b.card.votes.length - a.card.votes.length).slice(0, SHOWN)
      bullets(best.map(({ card, step }) => [card.text, ...cite(card), ...(step ? [` – ${step.text}`] : [])]))
      if (kind.length > SHOWN) text(`${kind.length - SHOWN} more in Appendix B.`)
    }
  }

  if (named.length && !themes.length) {
    heading(1, 'What each group raised')
    for (const g of [...named.map((x) => x.name), ...(others ? ['Others'] : [])]) {
      const theirs = notes.map((n) => n.card).filter((c) => from(c) === g).sort((a, b) => b.votes.length - a.votes.length)
      heading(2, `${g} (${many(theirs.length, 'note')})`)
      bullets(theirs.slice(0, QUOTED).map((c) => [c.text, ...cite(c)]))
    }
  }

  /* ---- Releases ---- */
  const uncovered = first ? map.steps.filter((s) => !map.cell(s.id, first.id).length) : []
  const loose = placed.filter((n) => !n.release).length
  if (map.releases.length) {
    heading(1, 'Proposed releases')
    table('What each release is for', ['Release', 'Outcome', 'Notes'], [28, 62, 10], map.releases.map((r) => [
      [r.name], [r.outcome || 'Not agreed'], [String(placed.filter((n) => n.release?.id === r.id).length)],
    ]))
    if (uncovered.length) text(`${first!.name} has no notes for ${many(uncovered.length, 'step')}: ${list(uncovered.map((s) => quote(s.text)))}. Check whether the story still works without ${uncovered.length === 1 ? 'it' : 'them'}.`)
    if (loose) text(`${many(loose, 'note')} on the map ${loose === 1 ? 'is' : 'are'} not in a release.`)
  }

  const next = paragraphs(mine.next)
  if (next.length) { heading(1, 'What happens next'); bullets(next.map((p) => [p.replace(/^[-•*]\s*/, '')])) }

  /* ---- Limits ---- */
  heading(1, 'Limits of this evidence')
  const bare = map.steps.filter((s) => !placed.some((n) => n.step.id === s.id))
  const limits: Span[][] = [
    ['The notes are what participants said. They have not been checked against other evidence.'],
    [`The map reflects the ${many(people, 'person', 'people')} who added to it or voted. It does not show how common a view is elsewhere.`],
  ]
  if (ranked.length) limits.push(['Votes show what this group favoured. People could see each other’s votes, which may have swayed them.'])
  if (themes.length) limits.push([`The group chose the themes, and another group might sort the same notes differently.${notes.length > sorted ? ` ${many(notes.length - sorted, 'note is', 'notes are')} not in a theme.` : ''}`])
  if (named.length) limits.push(['A group that did not raise something may still agree with it. The numbers show who wrote about it, not who was asked.'])
  if (bare.length) limits.push([`${many(bare.length, 'step has', 'steps have')} no notes: ${list(bare.map((s) => quote(s.text)))}. That may mean nobody discussed ${bare.length === 1 ? 'it' : 'them'}, not that nothing happens there.`])
  if (map.tray.length) limits.push([`${many(map.tray.length, 'note was', 'notes were')} never placed under a step.`])
  if (!meta.begins || !meta.ends) limits.push(['The map does not say where the story begins and ends.'])
  bullets(limits)

  /* ---- Appendices ---- */
  heading(1, 'Appendix A. How the workshop was run', true)
  for (const p of paragraphs(mine.setting)) text(p)
  const times = all.map((c) => c.createdAt)
  if (times.length) {
    const [from, to] = [day(times.reduce((a, b) => Math.min(a, b))), day(times.reduce((a, b) => Math.max(a, b)))]
    text(`The map was built ${from === to ? `on ${from}` : `between ${from} and ${to}`}, using user story mapping: the group lays out what people do from left to right, then adds details under each step${map.releases.length ? ' and divides them into releases' : ''}.`)
  }
  text('People added notes from their own phones, by speaking or typing, and saw them on a shared screen. Storywall limits each note to one point of up to 15 words. Speech was turned into text by speech recognition, and an AI model may have split longer speech into separate notes. Each person could check and change their notes before adding them. Anyone could move a note. Only its author or the host could reword or delete it.')
  const used = NOTE_COLORS.map((c) => ({ label: meta.legend[c], n: notes.filter((x) => x.card.color === c).length })).filter((x) => x.n)
  if (used.length) table('Kinds of note', ['Kind', 'Notes'], [80, 20], used.map((x) => [[x.label], [String(x.n)]]))
  if (themes.length && votes) text(`${many(voters, 'person', 'people')} cast ${many(votes, 'vote')} on the map itself. These are separate from the votes on themes. Each could choose up to ${VOTES_EACH} items.`)
  if (themes.length) text('For the themes, people in the workshop grouped notes that said similar things and wrote what each group of notes says together. No software grouped or named them. Each note is in one theme at most.')
  if (named.length) {
    table('Groups people spoke for', ['Group', 'People'], [80, 20], [...named.map((g) => [[g.name], [String(g.people)]]), ...(others ? [[['Others'], [String(others)]]] : [])])
    text(`People chose their own group. ${others ? `Others are people who gave no group, or whose group had fewer than ${SMALLEST_GROUP} people in it, so that nobody can be picked out. ` : ''}${themes.length ? `The report says a theme stood out for a group when at least ${SMALLEST_GROUP} of its people raised it, at twice the rate of everyone else or more. This counts people, not notes, so one person repeating a point does not add weight.` : ''}`)
  }
  text(`Storywall drafted this report on ${day(now)} by counting and quoting what was on the map. No AI was used to write it. ${Object.values(mine).some((v) => v?.trim()) ? 'The host wrote the opening message, purpose, next steps and description of the workshop, where these are included. ' : ''}Deleted notes are not counted. Names of the people who wrote each note are left out.${meta.agents ? ' The map also has rules for an AI agent. They are not counted here, and are in the story map file.' : ''}`)

  heading(1, 'Appendix B. Every note', true)
  text(`The numbers in square brackets in this report refer to these notes. They follow the map as it was on ${day(now)}, and may change if the map does.`)
  const rows = (some: typeof notes) => some.map(({ card, step, release }): Span[][] => [
    [String(number.get(card.id))], [card.text + (card.done ? ' (marked done)' : '')], [step?.text ?? '–'], [meta.legend[card.color]], ...(named.length ? [[from(card)]] : []), [release?.name ?? '–'], [String(card.votes.length)],
  ])
  const columns = ['No.', 'Note', 'Step', 'Kind', ...(named.length ? ['Group'] : []), 'Release', 'Votes']
  const widths = named.length ? [6, 28, 17, 13, 15, 12, 9] : [7, 34, 21, 14, 14, 10]
  for (const g of map.groups) {
    const some = placed.filter((n) => g.steps.includes(n.step))
    if (some.length) table(g.activity?.text ?? 'Steps not grouped', columns, widths, rows(some), true)
  }
  if (map.tray.length) table('Not placed under a step', columns, widths, rows(notes.slice(placed.length)), true)
  if (!notes.length) text('There are no notes on the map yet.')

  if (themes.length) {
    heading(1, 'Appendix C. Notes in each theme', true)
    for (const t of themes) {
      table(t.theme.text, ['Note', ...(named.length ? ['Group'] : []), 'Votes'], named.length ? [68, 20, 12] : [88, 12],
        t.notes.map((c) => [[c.text, ...cite(c)], ...(named.length ? [[from(c)]] : []), [String(c.votes.length)]]))
    }
    const rest = notes.filter((n) => !themes.some((t) => t.notes.includes(n.card)))
    if (rest.length) text('Not in a theme: ', ...rest.flatMap(({ card }, i): Span[] => [i ? ', ' : '', { ref: number.get(card.id)! }]), '.')
  }

  return { title: meta.title, subtitle: `Story mapping workshop report, ${day(now)}`, blocks }
}
