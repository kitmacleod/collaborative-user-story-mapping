import { useState } from 'react'
import { hasAgent, MAY, mayEdit, mayOf, ruleOf, RULES, type Card, type CardKind, type May, type NoteColor, type Rule, type Who } from '../shared/model'
import { checkPoint, splitPoints } from '../shared/points'
import { Dialog, paper, RulePicker, Swatches, toast } from './bits'
import type { Live, View } from './live'

export interface Draft { kind: CardKind; parent: string | null; release: string | null; rule?: Rule }

const NAMES: Record<CardKind, string> = { persona: 'person', activity: 'activity', step: 'step', note: 'sticky', theme: 'theme', rule: 'agent rule' }
const HINTS: Record<CardKind, string> = {
  persona: 'Who is this story about? A name and a few words.',
  activity: 'A bigger goal that groups some steps. Start with a verb.',
  step: 'What does someone do next? Start with a verb.',
  note: 'One point. Say it so it makes sense on its own.',
  theme: 'What do these stickies say together? “Volunteers feel unsafe alone”, not just “Safety”.',
  rule: 'One thing to agree about the agent’s part in this step.',
}

export async function attempt(result: Promise<string | null>): Promise<boolean> {
  const reason = await result
  if (reason) toast(reason)
  return !reason
}

export function removeCard(live: Live, card: Card) {
  void attempt(live.do({ op: 'card.delete', id: card.id })).then((ok) => {
    if (ok) toast(`Deleted “${card.text}”`, 'Undo', () => void attempt(live.do({ op: 'card.restore', id: card.id })))
  })
}

export function vote(live: Live, card: Card, me: string) {
  void attempt(live.do({ op: 'card.vote', id: card.id, on: !card.votes.includes(me) }))
}

/** Add a card, or open one to change, move, vote on or delete it. */
export function CardDialog({ live, view, card, draft, onClose }: { live: Live; view: View; card?: Card; draft?: Draft; onClose: () => void }) {
  const kind = card?.kind ?? draft!.kind
  const mine = !card || mayEdit(card, view.me, view.host)
  const [text, setText] = useState(card?.text ?? '')
  const [color, setColor] = useState<NoteColor>(card?.color ?? 'yellow')
  const [parent, setParent] = useState(card ? (card.parent ?? '') : (draft?.parent ?? ''))
  const [release, setRelease] = useState(card ? (card.release ?? '') : (draft?.release ?? ''))
  const [theme, setTheme] = useState(card?.theme ?? '')
  const [personas, setPersonas] = useState(card?.personas ?? [])
  const [rule, setRule] = useState<Rule>(card?.rule ?? draft?.rule ?? 'goal')
  const [who, setWho] = useState<Who>(card?.who ?? 'person')
  const [may, setMay] = useState<May>(card ? mayOf(card).id : 'prepare')
  const { stop, tip } = checkPoint(text, kind)
  const split = splitPoints(text, kind)

  const add = (t: string) => attempt(live.do({ op: 'card.add', id: crypto.randomUUID(), kind, text: t, color, parent: parent || null, release: release || null, ...(kind === 'rule' && { rule }) }))

  const save = async () => {
    if (!card) {
      await add(text.trim())
      return onClose()
    }
    const jobs: Promise<boolean>[] = []
    if (mine && (text.trim() !== card.text || color !== card.color)) jobs.push(attempt(live.do({ op: 'card.edit', id: card.id, text: text.trim(), color })))
    if (personas.join() !== card.personas.join()) jobs.push(attempt(live.do({ op: 'card.edit', id: card.id, personas })))
    if (kind === 'step' && (who !== (card.who ?? 'person') || may !== mayOf(card).id)) jobs.push(attempt(live.do({ op: 'card.edit', id: card.id, who, may })))
    if (kind === 'rule' && rule !== card.rule) jobs.push(attempt(live.do({ op: 'card.edit', id: card.id, rule })))
    if (parent !== (card.parent ?? '') || release !== (card.release ?? '')) {
      const siblings = kind === 'step' ? view.map.steps.filter((s) => s.parent === parent) : kind === 'rule' ? view.map.rules(parent, rule) : view.map.cell(parent, release || null)
      const pos = Math.max(0, ...siblings.map((s) => s.pos)) + 1
      jobs.push(attempt(live.do({ op: 'card.move', id: card.id, parent: parent || null, release: release || null, pos })))
    }
    if (kind === 'note' && theme !== (card.theme ?? '')) jobs.push(attempt(live.do({ op: 'card.sort', id: card.id, theme: theme || null })))
    onClose()
    await Promise.all(jobs)
  }

  /** One place earlier or later in the story, for people not using a mouse. */
  const shift = (by: -1 | 1) => {
    if (!card) return
    const row = kind === 'activity' ? view.map.groups.flatMap((g) => g.activity ?? []) : view.map.steps.filter((s) => s.parent === card.parent)
    const at = row.findIndex((c) => c.id === card.id)
    const near = row[at + by]
    if (!near) return toast(by < 0 ? 'It’s already first.' : 'It’s already last.')
    const beyond = row[at + 2 * by]?.pos ?? near.pos + by
    void attempt(live.do({ op: 'card.move', id: card.id, parent: card.parent, release: null, pos: (near.pos + beyond) / 2 }))
  }

  return (
    <Dialog title={card ? `${NAMES[kind][0]!.toUpperCase()}${NAMES[kind].slice(1)}` : `Add ${/^a/.test(NAMES[kind]) ? 'an' : 'a'} ${NAMES[kind]}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!stop || !mine) void save() }}>
        <textarea
          className={`note-input ${paper({ kind, color, rule })}`} aria-label="Text" placeholder={kind === 'rule' ? ruleOf(rule).ask : HINTS[kind]}
          value={text} readOnly={!mine} autoFocus={!card} rows={3} maxLength={400}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form!.requestSubmit() } }}
        />
        {mine && text.trim() && (stop || tip) && <p className={stop ? 'rule stop' : 'rule'}>{stop ?? tip}</p>}
        {!card && split.length > 1 && split.every((s) => !checkPoint(s, kind).stop) && (
          <button type="button" onClick={async () => { onClose(); for (const s of split) await add(s) }}>Add as {split.length} separate stickies</button>
        )}
        {card && <p className="byline">Added by {card.authorName}{mine ? '' : '. Only they or the host can change the words.'}</p>}

        {kind === 'note' && <Swatches value={color} legend={view.meta.legend} onChange={setColor} disabled={!mine} />}
        {kind === 'note' && (
          <div className="row">
            <label>Step
              <select value={parent} onChange={(e) => setParent(e.target.value)}>
                <option value="">Not placed yet</option>
                <StepOptions view={view} />
              </select>
            </label>
            {view.map.releases.length > 0 && parent && (
              <label>Release
                <select value={release} onChange={(e) => setRelease(e.target.value)}>
                  <option value="">Not in a release yet</option>
                  {view.map.releases.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
            )}
          </div>
        )}
        {kind === 'rule' && <RulePicker value={rule} onChange={setRule} />}
        {kind === 'rule' && (
          <label>Step
            <select required value={parent} onChange={(e) => setParent(e.target.value)}><StepOptions view={view} /></select>
          </label>
        )}
        {kind === 'step' && card && view.meta.agents && (view.host ? <>
          <Choice legend="Who does this step?" name="who" value={who} onChange={setWho} options={[{ id: 'person', name: 'Person' }, { id: 'agent', name: 'Agent' }, { id: 'both', name: 'Both' }]} />
          {who !== 'person' && <Choice legend="How far may the agent go?" name="may" value={may} onChange={setMay} options={MAY} hint={MAY.find((m) => m.id === may)!.means} />}
        </> : <p className="byline">{hasAgent(card) ? `${mayOf(card).does}. ${mayOf(card).means}` : 'A person does this step.'} Only the host can change who does it.</p>)}
        {kind === 'step' && card && view.meta.agents && hasAgent(card) && (
          <dl className="agreed">{RULES.map((r) => {
            const agreed = view.map.rules(card.id, r.id)
            return <div key={r.id}><dt>{r.name}</dt><dd>{agreed.length ? agreed.map((c) => <p key={c.id}>{c.text}</p>) : 'Nothing agreed yet'}</dd></div>
          })}</dl>
        )}
        {card && kind === 'note' && view.map.themes.length > 0 && (
          <label>Theme
            <select value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="">Not in a theme yet</option>
              {view.map.themes.map(({ theme: t }) => <option key={t.id} value={t.id}>{t.text}</option>)}
            </select>
          </label>
        )}
        {kind === 'step' && (
          <label>Activity
            <select value={parent} onChange={(e) => setParent(e.target.value)}>
              <option value="">Not grouped yet</option>
              {view.map.groups.map((g) => g.activity && <option key={g.activity.id} value={g.activity.id}>{g.activity.text}</option>)}
            </select>
          </label>
        )}
        {kind === 'activity' && card && view.map.personas.length > 0 && (
          <fieldset className="checks"><legend>Who does this?</legend>
            {view.map.personas.map((p) => (
              <label key={p.id} className="check">
                <input type="checkbox" checked={personas.includes(p.id)} onChange={(e) => setPersonas(e.target.checked ? [...personas, p.id] : personas.filter((x) => x !== p.id))} />{p.text}
              </label>
            ))}
          </fieldset>
        )}
        {card && (kind === 'step' || kind === 'activity') && (
          <div className="row"><button type="button" onClick={() => shift(-1)}>Move earlier</button><button type="button" onClick={() => shift(1)}>Move later</button></div>
        )}
        {card && (kind === 'note' || kind === 'theme') && (
          <div className="row">
            <button type="button" aria-pressed={card.votes.includes(view.me)} onClick={() => vote(live, card, view.me)}>{card.votes.includes(view.me) ? 'Take back vote' : 'Vote for this'} ({card.votes.length})</button>
            {kind === 'note' && <button type="button" aria-pressed={card.done} onClick={() => void attempt(live.do({ op: 'card.edit', id: card.id, done: !card.done }))}>{card.done ? 'Mark as not done' : 'Mark as done'}</button>}
          </div>
        )}
        <footer>
          {card && mine && <button type="button" className="danger" onClick={() => { removeCard(live, card); onClose() }}>Delete</button>}
          <button className="primary" disabled={mine && !!stop}>{card ? 'Save' : `Add ${NAMES[kind]}`}</button>
        </footer>
      </form>
    </Dialog>
  )
}

function Choice<T extends string>({ legend, name, value, options, hint, onChange }: { legend: string; name: string; value: T; options: readonly { id: T; name: string }[]; hint?: string; onChange: (v: T) => void }) {
  return (
    <fieldset className="choice"><legend>{legend}</legend>
      {options.map((o) => <label key={o.id}><input type="radio" className="sr" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />{o.name}</label>)}
      {hint && <p className="hint">{hint}</p>}
    </fieldset>
  )
}

/** Every step, or only those an agent has a part in. */
export function StepOptions({ view, agents }: { view: View; agents?: boolean }) {
  return <>{view.map.groups.map((g) => ({ ...g, steps: agents ? g.steps.filter(hasAgent) : g.steps })).map((g) => g.steps.length > 0 && (
    <optgroup key={g.activity?.id ?? 'loose'} label={g.activity?.text ?? 'Not grouped yet'}>
      {g.steps.map((s) => <option key={s.id} value={s.id}>{s.text}</option>)}
    </optgroup>
  ))}</>
}
