import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { VOTES_EACH, asking, hasAgent, mayEdit, mayOf, ruleOf, RULES, type Card, type CardKind, type NoteColor, type Rule } from '../shared/model'
import { checkPoint } from '../shared/points'
import { api, why, type Config } from './api'
import { go, paper as paperOf, RulePicker, Swatches, toast } from './bits'
import { attempt, CardDialog, removeCard, StepOptions, vote } from './CardDialog'
import type { Live, View } from './live'
import { listen, MAX_SECONDS, voiceMode, type Listening } from './voice'

const FOLLOW = 'follow'
const TRAY = 'tray'

export function Phone({ live, view, config, onWall }: { live: Live; view: View; config: Config; onWall: () => void }) {
  const [tab, setTab] = useState<'say' | 'map' | 'themes'>('say')
  const themes = view.map.themes.length > 0
  return (
    <div className="phone">
      <header>
        <button className="quiet" onClick={() => go('/')}>Maps</button>
        <h1>{view.meta.title}</h1>
      </header>
      {view.status !== 'live' && <p className="signal" role="status">No connection. {view.unsent ? 'Your stickies are kept here and will go up when you’re back.' : 'Trying again.'}</p>}
      {/* Kept mounted, so looking at the map doesn't lose a half-written sticky. */}
      <div className="phone-tab" hidden={tab !== 'say'}><SpeakFor live={live} view={view} /><Say live={live} view={view} config={config} /></div>
      {tab === 'map' && <div className="phone-tab"><MapList live={live} view={view} onWall={onWall} /></div>}
      {tab === 'themes' && <div className="phone-tab"><ThemeList live={live} view={view} /></div>}
      <nav style={{ '--tabs': themes ? 3 : 2 } as CSSProperties}>
        <button aria-current={tab === 'say' ? 'page' : undefined} onClick={() => setTab('say')}>Add</button>
        <button aria-current={tab === 'map' ? 'page' : undefined} onClick={() => setTab('map')}>See the map</button>
        {themes && <button aria-current={tab === 'themes' ? 'page' : undefined} onClick={() => setTab('themes')}>Themes</button>}
      </nav>
    </div>
  )
}

/** Asked once, when the host has set up groups. */
function SpeakFor({ live, view }: { live: Live; view: View }) {
  const groups = view.meta.groups ?? []
  const saved = view.meta.speaksFor?.[view.me]
  const mine = groups.find((g) => g.id === saved)
  const [asking, setAsking] = useState(false)
  if (!groups.length) return null
  const answered = saved === null || !!mine
  const pick = (group: string | null) => { void attempt(live.do({ op: 'speak', for: group })); setAsking(false) }
  if (answered && !asking) return <p className="speaks">{mine ? `Speaking for: ${mine.name}` : 'Not speaking for a group'} <button className="quiet" onClick={() => setAsking(true)}>Change</button></p>
  return (
    <section className="speak">
      <h2>Who do you speak for today?</h2>
      <div className="row">
        {groups.map((g) => <button key={g.id} aria-pressed={saved === g.id} onClick={() => pick(g.id)}>{g.name}</button>)}
        <button aria-pressed={saved === null} onClick={() => pick(null)}>None, or rather not say</button>
      </div>
      <p className="hint">The report shows what each group raised, not names. People in this workshop may still be able to tell.</p>
    </section>
  )
}

/* ---- The pad: say something, check it's one point, stick it up ---- */

function Say({ live, view, config }: { live: Live; view: View; config: Config }) {
  const [kind, setKind] = useState<CardKind>('note')
  const [color, setColor] = useState<NoteColor>('yellow')
  const [rule, setRule] = useState<Rule>('goal')
  const [where, setWhere] = useState(FOLLOW)
  /** One entry per sticky. More than one when they said more than one thing. */
  const [notes, setNotes] = useState<string[]>([''])
  const [phase, setPhase] = useState<'idle' | 'starting' | 'listening' | 'thinking'>('idle')
  const [problem, setProblem] = useState('')
  const [leaving, setLeaving] = useState<string | null>(null)
  const session = useRef<Listening | null>(null)
  const ring = useRef<HTMLButtonElement>(null)
  const finishRef = useRef<() => void>(() => {})
  const [mode] = useState(() => voiceMode(config.listens))

  const focused = view.meta.focus ? view.cards.get(view.meta.focus) : undefined
  const agents = !!view.meta.agents
  const asked = asking(view.meta, view.cards)
  const chosen = where === FOLLOW ? focused : where === TRAY ? undefined : view.cards.get(where)
  const checks = notes.map((n) => checkPoint(n, kind))
  const blank = notes.every((n) => !n.trim())
  const needsStep = kind === 'rule' && !(chosen && hasAgent(chosen))
  const ready = !blank && !needsStep && checks.every((c) => !c.stop)

  /* When the room is asked about an agent step, turn the pad to that question. Wait for an empty pad,
     so nobody's words end up answering a different question from the one they heard. */
  const question = asked ? `${asked.step.id}|${asked.rule.id}` : agents ? 'none' : 'off'
  const turnedTo = useRef('off')
  useEffect(() => {
    if (!blank || phase !== 'idle' || turnedTo.current === question) return
    turnedTo.current = question
    if (asked) { setKind('rule'); setRule(asked.rule.id); setWhere(asked.step.id) }
    else if (kind === 'rule') { setKind('note'); setWhere(FOLLOW) }
  })

  useEffect(() => () => session.current?.cancel(), [])
  useEffect(() => {
    if (phase !== 'listening') return
    const t = setTimeout(() => finishRef.current(), MAX_SECONDS * 1000)
    return () => clearTimeout(t)
  }, [phase])

  const begin = async () => {
    setProblem('')
    setPhase('starting')
    try {
      session.current = await listen(mode, {
        level: (v) => ring.current?.style.setProperty('--level', String(v)),
        words: (t) => setNotes([t]),
        ended: () => finishRef.current(),
      })
      setNotes([''])
      setPhase('listening')
    } catch (e) { setProblem(why(e)); setPhase('idle') }
  }
  const finish = async () => {
    const s = session.current
    if (!s || phase !== 'listening') return
    session.current = null
    setPhase('thinking')
    try {
      const got = await s.stop()
      const { points } = 'wav' in got
        ? await api<{ points: string[] }>(`boards/${live.board}/listen?kind=${kind}`, { body: got.wav })
        : await api<{ points: string[] }>(`boards/${live.board}/split`, { body: { text: got.text, kind } })
      if (!points.length) throw new Error('We didn’t catch that. Tap, speak, then tap again.')
      setNotes(points)
    } catch (e) { setProblem(why(e)) }
    setPhase('idle')
  }
  finishRef.current = () => void finish()

  const split = async () => {
    setPhase('thinking')
    try {
      const { points } = await api<{ points: string[] }>(`boards/${live.board}/split`, { body: { text: notes.join('\n'), kind } })
      if (points.length) setNotes(points)
    } catch (e) { setProblem(why(e)) }
    setPhase('idle')
  }
  const post = () => {
    const parent = kind === 'note' || kind === 'rule' ? (chosen?.id ?? null) : kind === 'step' ? (chosen?.parent ?? null) : null
    for (const text of notes) void attempt(live.do({ op: 'card.add', id: crypto.randomUUID(), kind, text: text.trim(), color, parent, ...(kind === 'rule' && { rule }) }))
    setLeaving(notes[0]!)
    setTimeout(() => setLeaving(null), 450)
    setNotes([''])
    navigator.vibrate?.(30)
  }
  const change = (i: number, text: string | null) => {
    const next = text === null ? notes.filter((_, j) => j !== i) : notes.map((n, j) => (j === i ? text : n))
    setNotes(next.length ? next : [''])
  }

  const paper = paperOf({ kind, color, rule })
  const busy = phase === 'listening' || phase === 'thinking'
  const mine = [...view.cards.values()].filter((c) => c.authorId === view.me).sort((a, b) => b.createdAt - a.createdAt).slice(0, 3)

  return <>
    <div className="target">
      <label><span className="sr">What are you adding?</span>
        <select value={kind} onChange={(e) => {
          const next = e.target.value as CardKind
          setKind(next)
          if (next === 'rule') setWhere(focused && hasAgent(focused) ? focused.id : view.map.steps.find(hasAgent)?.id ?? FOLLOW)
          else if (kind === 'rule') setWhere(FOLLOW)
        }}>
          <option value="note">Detail under a step</option><option value="step">New step</option><option value="activity">New activity</option><option value="persona">New person</option>
          {(kind === 'rule' || (agents && view.map.steps.some(hasAgent))) && <option value="rule">Rule for the agent</option>}
        </select>
      </label>
      {kind === 'rule' && (
        <label><span className="sr">Which step is it about?</span>
          <select value={needsStep ? '' : where} onChange={(e) => setWhere(e.target.value)}>
            {needsStep && <option value="">Choose a step the agent does</option>}
            <StepOptions view={view} agents />
          </select>
        </label>
      )}
      {kind === 'note' && (
        <label><span className="sr">Where does it go?</span>
          <select value={chosen || where !== FOLLOW ? where : FOLLOW} onChange={(e) => setWhere(e.target.value)}>
            <option value={FOLLOW}>{focused ? `With the room: ${focused.text}` : 'Follow the room'}</option>
            <option value={TRAY}>Leave it for the host to place</option>
            <StepOptions view={view} />
          </select>
        </label>
      )}
    </div>

    {kind === 'rule' && chosen && <div className="question"><span>{chosen.text}</span><h2>{ruleOf(rule).ask}</h2></div>}

    <div className="pads">
      {leaving && <div className={`pad leaving ${paper}`} aria-hidden="true">{leaving}</div>}
      {notes.length > 1 && <p className="split-note">You made {notes.length} points, so here are {notes.length} stickies.</p>}
      {notes.map((text, i) => (
        <div className={`pad ${paper}`} key={i}>
          <textarea
            aria-label={notes.length > 1 ? `Sticky ${i + 1}` : 'Your sticky'} value={text} maxLength={400} readOnly={busy}
            rows={notes.length > 1 ? 2 : 4} placeholder={phase === 'listening' ? 'Listening' : PLACEHOLDER[kind]}
            onChange={(e) => change(i, e.target.value)}
          />
          {!busy && text.trim() && (checks[i]!.stop || checks[i]!.tip) && <p className={checks[i]!.stop ? 'rule stop' : 'rule'}>{checks[i]!.stop ?? checks[i]!.tip}</p>}
          {!busy && notes.length === 1 && /points/.test(checks[0]!.stop ?? '') && <button onClick={split}>Split it for me</button>}
          {!busy && (notes.length > 1 || text) && <button className="quiet" onClick={() => change(i, null)}>{notes.length > 1 ? 'Drop this one' : 'Clear'}</button>}
        </div>
      ))}
    </div>

    {kind === 'note' && <Swatches value={color} legend={view.meta.legend} onChange={setColor} />}
    {kind === 'rule' && <RulePicker value={rule} onChange={setRule} disabled={busy} />}
    {problem && <p className="problem" role="alert">{problem}</p>}

    <div className="controls">
      {mode !== 'none' && (
        <button
          ref={ring} className={`mic ${phase}${phase === 'idle' && blank ? ' primary' : ''}`} disabled={phase === 'starting' || phase === 'thinking'}
          onClick={() => (phase === 'listening' ? void finish() : void begin())}
        >
          {phase === 'listening' ? 'Done' : phase === 'thinking' ? 'Writing' : blank ? 'Speak' : 'Say it again'}
        </button>
      )}
      <button className={blank ? 'stick' : 'primary stick'} disabled={!ready || busy} onClick={post}>{notes.length > 1 ? `Stick up all ${notes.length}` : 'Stick it up'}</button>
    </div>
    {mode === 'none' && <p className="hint">This browser can’t listen. Type above, or tap the microphone on your keyboard.</p>}

    {mine.length > 0 && (
      <section className="mine">
        <h2>You just added</h2>
        <ul>{mine.map((c) => <li key={c.id}><span className={`chip ${paperOf(c)}`} />{c.text}<button className="quiet" onClick={() => removeCard(live, c)}>Delete</button></li>)}</ul>
      </section>
    )}
  </>
}

const PLACEHOLDER: Record<CardKind, string> = {
  note: 'One point per sticky. Say it in one breath.',
  step: 'What does someone do next? Start with a verb.',
  activity: 'What bigger goal do these steps add up to?',
  persona: 'Who is this about? A name and a few words.',
  theme: 'What do these stickies say together?',
  rule: 'One point per sticky. Say it in one breath.',
}

/* ---- Themes: vote on what the notes add up to, and help sort them ---- */

function ThemeList({ live, view }: { live: Live; view: View }) {
  const [open, setOpen] = useState<string | null>(null)
  const { themes, unsorted } = view.map
  const used = themes.filter((t) => t.theme.votes.includes(view.me)).length
  const card = open ? view.cards.get(open) : undefined
  const row = (c: Card) => <li key={c.id} className={`c-${c.color}`}><button className="text" onClick={() => setOpen(c.id)}>{c.text}</button></li>
  return (
    <div className="list">
      <p className="hint">{VOTES_EACH - used} of {VOTES_EACH} theme votes left. Tap a sticky to move it to another theme.</p>
      {themes.map(({ theme, notes }) => (
        <section key={theme.id}>
          <ul><li className="k-theme">
            <button className="text" onClick={() => setOpen(theme.id)}>{theme.text}</button>
            <button className="vote" aria-pressed={theme.votes.includes(view.me)} aria-label={`Vote for ${theme.text}`} onClick={() => vote(live, theme, view.me)}>● {theme.votes.length}</button>
          </li></ul>
          <details><summary>{notes.length === 1 ? '1 sticky' : `${notes.length} stickies`}</summary><ul>{notes.map(row)}</ul></details>
        </section>
      ))}
      {unsorted.length > 0 && <section><h2>Not in a theme yet ({unsorted.length})</h2><ul>{unsorted.map(row)}</ul></section>}
      {card && <CardDialog key={card.id} live={live} view={view} card={card} onClose={() => setOpen(null)} />}
    </div>
  )
}

/* ---- Reading the map on a phone ---- */

function MapList({ live, view, onWall }: { live: Live; view: View; onWall: () => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const { map } = view
  const used = [...view.cards.values()].filter((c) => c.kind !== 'theme' && c.votes.includes(view.me)).length
  const card = open ? view.cards.get(open) : undefined
  const row = (c: Card) => (
    <li key={c.id} className={`c-${c.color}${c.done ? ' done' : ''}`}>
      <button className="text" onClick={() => setOpen(c.id)}>{c.text}<small>{c.authorName}{mayEdit(c, view.me, false) && ' (you)'}{c.release && view.releases.get(c.release) && `, in ${view.releases.get(c.release)!.name}`}</small></button>
      <button className="vote" aria-pressed={c.votes.includes(view.me)} aria-label={`Vote for ${c.text}`} onClick={() => vote(live, c, view.me)}>● {c.votes.length}</button>
    </li>
  )
  const releases = [...map.releases, null]
  return (
    <div className="list">
      <p className="hint">{VOTES_EACH - used} of {VOTES_EACH} votes left. <button className="quiet" onClick={() => { onWall(); toast('This is the big-screen view. Phone view is under Settings.') }}>Open the big-screen view</button></p>
      {map.groups.length === 0 && map.tray.length === 0 && <p className="empty">Nothing on the map yet. Add the first step.</p>}
      {map.groups.map((g) => (
        <section key={g.activity?.id ?? 'loose'}>
          <h2 className="k-activity">{g.activity?.text ?? 'Steps not grouped yet'}</h2>
          {g.steps.map((s) => {
            const notes = releases.flatMap((r) => map.cell(s.id, r?.id ?? null))
            return (
              <details key={s.id} open={view.meta.focus === s.id || undefined}>
                <summary className="k-step"><span>{s.text}{view.meta.agents && hasAgent(s) && <small>{s.who === 'both' ? 'Person and agent' : mayOf(s).does}</small>}</span><span>{notes.length}</span></summary>
                {view.meta.agents && hasAgent(s) && <ul>{RULES.flatMap((r) => map.rules(s.id, r.id).map((c) => (
                  <li key={c.id} className={`r-${r.id}`}><button className="text" onClick={() => setOpen(c.id)}>{c.text}<small>{r.name}, {c.authorName}</small></button></li>
                )))}</ul>}
                <ul>{notes.map(row)}</ul>
              </details>
            )
          })}
        </section>
      ))}
      {map.tray.length > 0 && <section><h2>Waiting to be placed</h2><ul>{map.tray.map(row)}</ul></section>}
      {card && <CardDialog key={card.id} live={live} view={view} card={card} onClose={() => setOpen(null)} />}
    </div>
  )
}
