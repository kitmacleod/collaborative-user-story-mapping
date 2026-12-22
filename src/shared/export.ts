import { layout, type Card, type Meta, type Release } from './model'

export interface Board { meta: Meta; cards: Iterable<Card>; releases: Iterable<Release> }

const line = (s: string) => s.replace(/\s+/g, ' ').trim()

/** A `.storymap.md` file in the format Jeff Patton's Story Mapping plugin for Claude reads. */
export function toStorymapMd({ meta, cards, releases }: Board, today = new Date().toISOString().slice(0, 10)): string {
  const map = layout(cards, releases)
  const tag = new Map(map.releases.map((r, i) => [r.id, `R${i + 1}`]))
  const who = new Map(map.personas.map((p) => [p.id, line(p.text)]))
  const out: string[] = ['---', `title: ${line(meta.title)}`, 'type: storymap', `created: ${today}`, `updated: ${today}`, '---', '', `# ${line(meta.title)} — Story Map`, '']
  out.push('## Users', '')
  for (const p of map.personas) out.push(`### ${line(p.text)}`, '- **Card:** type', '- **Kind:** person', '')
  out.push('## Story Map', `Begins: ${line(meta.begins) || '(not agreed yet)'} · Ends: ${line(meta.ends) || '(not agreed yet)'}`, 'Goal level: functional', '')
  const questions: { text: string; step: string }[] = []
  for (const g of map.groups) {
    const doers = g.activity?.personas.map((id) => who.get(id)).filter(Boolean).join(', ')
    out.push(`### Activity: ${g.activity ? line(g.activity.text) : 'Not grouped yet'}${doers ? ` — ${doers}` : ''}`)
    for (const s of g.steps) {
      out.push(`#### Step: ${line(s.text)}`)
      for (const r of [...map.releases, null]) {
        for (const c of map.cell(s.id, r?.id ?? null)) {
          if (c.color === 'purple') { questions.push({ text: line(c.text), step: line(s.text) }); continue }
          const tags = [r && `[${tag.get(r.id)}]`, c.color === 'pink' && '[recover]'].filter(Boolean).join(' ')
          out.push(`- ${line(c.text)}${tags ? ` ${tags}` : ''}`)
        }
      }
    }
    out.push('')
  }
  out.push('## Releases', '')
  map.releases.forEach((r, i) => {
    out.push(`### R${i + 1}: ${line(r.name)}`)
    if (r.outcome) out.push(`- **Target outcome:** ${line(r.outcome)}`)
    out.push('')
  })
  for (const c of map.tray) if (c.color === 'purple') questions.push({ text: line(c.text), step: '' })
  out.push('## Discussions We Still Need to Have', '')
  if (questions.length) {
    out.push('| ID | Discussion | Why it matters | Where | Raised in | Status |', '|---|---|---|---|---|---|')
    const cell = (s: string) => s.replace(/\|/g, '\\|')
    questions.forEach((q, i) => out.push(`| D${i + 1} | ${cell(q.text)} | | ${q.step ? `Story Map: ${cell(q.step)}` : 'Story Map'} | Storywall workshop | still to have |`))
    out.push('')
  }
  const waiting = map.tray.filter((c) => c.color !== 'purple')
  if (waiting.length) out.push('## Not Placed Yet', '', ...waiting.map((c) => `- ${line(c.text)}`), '')
  return out.join('\n')
}

/** One row per note, for a spreadsheet or a backlog import. */
export function toCsv({ meta, cards, releases }: Board): string {
  const map = layout(cards, releases)
  // A leading = + - @ would run as a formula in a spreadsheet.
  const q = (v: string | number) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`
  const rows = [['Activity', 'Step', 'Release', 'Story', 'Type', 'Theme', 'Votes', 'Done', 'Added by']]
  const theme = new Map(map.themes.flatMap((t) => t.notes.map((n) => [n.id, t.theme.text])))
  const row = (a: string, s: string, r: string, c: Card) =>
    rows.push([a, s, r, c.text, meta.legend[c.color], theme.get(c.id) ?? '', String(c.votes.length), c.done ? 'yes' : '', c.authorName])
  for (const g of map.groups) for (const s of g.steps) for (const r of [...map.releases, null]) {
    for (const c of map.cell(s.id, r?.id ?? null)) row(g.activity?.text ?? '', s.text, r?.name ?? '', c)
  }
  for (const c of map.tray) row('', '', '', c)
  return rows.map((r) => r.map(q).join(',')).join('\r\n')
}
