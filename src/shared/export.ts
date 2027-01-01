import { agentGaps, hasAgent, layout, mayOf, RULES, type Card, type Layout, type Meta, type Release } from './model'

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
  if (meta.agents && map.steps.some(hasAgent)) out.push(...forAgent(map))
  out.push('## Story Map', `Begins: ${line(meta.begins) || '(not agreed yet)'} · Ends: ${line(meta.ends) || '(not agreed yet)'}`, 'Goal level: functional', '')
  const questions: { text: string; step: string }[] = []
  for (const g of map.groups) {
    const doers = g.activity?.personas.map((id) => who.get(id)).filter(Boolean).join(', ')
    out.push(`### Activity: ${g.activity ? line(g.activity.text) : 'Not grouped yet'}${doers ? ` — ${doers}` : ''}`)
    for (const s of g.steps) {
      out.push(`#### Step: ${line(s.text)}`)
      if (meta.agents) {
        out.push(`- **Who:** ${s.who === 'both' ? 'person and agent' : (s.who ?? 'person')}`)
        if (hasAgent(s)) {
          out.push(`- **May:** ${mayOf(s).id}`)
          for (const r of RULES) {
            const agreed = map.rules(s.id, r.id).map((c) => line(c.text))
            for (const text of agreed.length ? agreed : ['NOT AGREED']) out.push(`- **${r.name}:** ${text}`)
          }
        }
      }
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

/** How to read the agent lines, and what has to be settled before an agent starts. */
function forAgent(map: Layout): string[] {
  const number = new Map(map.steps.map((s, i) => [s.id, i + 1]))
  const gaps = agentGaps(map)
  return [
    '## For the Agent', '',
    'Do only the steps marked **Who:** agent, or your share of those marked person and agent. Leave the rest to people.', '',
    '- **May: prepare** means get things ready. A person decides.',
    '- **May: recommend** means suggest what to do. A person decides.',
    '- **May: decide** means act on your own, within the guardrails.', '',
    'Follow every guardrail. Hand over to a person when a hand-off line says so. When something goes wrong, do what the recovery line says, and if it doesn’t cover it, stop and ask.', '',
    'For whoever sets up the agent: these lines are instructions, not locks. Limit what the agent has permission to do as well.', '',
    ...(gaps.length ? ['### Settle These First', 'The workshop has not agreed these. Do not start these steps. Ask a person.', '', ...gaps.map((g) => `- Step ${number.get(g.step.id)}, ${line(g.step.text)}: no ${g.rule.name.toLowerCase()}`), ''] : []),
  ]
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
  for (const g of map.groups) for (const s of g.steps) {
    for (const r of [...map.releases, null]) for (const c of map.cell(s.id, r?.id ?? null)) row(g.activity?.text ?? '', s.text, r?.name ?? '', c)
    if (!meta.agents || !hasAgent(s)) continue
    for (const r of RULES) for (const c of map.rules(s.id, r.id)) rows.push([g.activity?.text ?? '', s.text, '', c.text, `Agent: ${r.name.toLowerCase()}`, '', '', '', c.authorName])
  }
  for (const c of map.tray) row('', '', '', c)
  return rows.map((r) => r.map(q).join(',')).join('\r\n')
}
