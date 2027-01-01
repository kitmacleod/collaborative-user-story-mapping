import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { agentGaps, asking, hasAgent, mayOf, NOTE_COLORS, RULES, type Card, type NoteColor, type Release, type Rule } from '../shared/model'
import type { BoardInfo } from './api'
import { download, fileName, go, paper, Qr } from './bits'
import { attempt, CardDialog, type Draft } from './CardDialog'
import { toStorymapMd } from '../shared/export'
import { useDrag, type Drop } from './drag'
import type { Live, View } from './live'
import { ReleaseDialog } from './ReleaseDialog'
import { Settings } from './Settings'

type Open = { card: string } | { draft: Draft } | { release: Release | null } | 'settings' | 'join' | null

export function Wall({ live, view, info, onInfo, onPhone }: { live: Live; view: View; info?: BoardInfo; onInfo: (i: BoardInfo) => void; onPhone: () => void }) {
  const { map, meta } = view
  const [open, setOpen] = useState<Open>(null)
  const [only, setOnly] = useState<NoteColor | null>(null)
  const [sorting, setSorting] = useState(false)
  const [side, setSide] = useState(true)
  const { dragging, grab, dragged } = useDrag(live, view)
  const { frame, content, zoom, setZoom } = useZoom()
  const openCard = useCallback((card: Card) => { if (!dragged()) setOpen({ card: card.id }) }, [dragged])

  const at = map.steps.findIndex((s) => s.id === meta.focus)
  const walk = useCallback((index: number | null) => {
    const step = index === null ? null : map.steps[index]?.id
    if (step !== undefined) void attempt(live.do({ op: 'focus', step }))
  }, [live, map])
  const agents = !!meta.agents
  const asked = asking(meta, view.cards)
  const gaps = agents ? agentGaps(map) : []
  const ask = (step: string, rule: Rule) => void attempt(live.do({ op: 'focus', step, ask: rule }))
  const askedAt = gaps.findIndex((g) => g.step.id === asked?.step.id && g.rule.id === asked.rule.id)
  /* The gap after this one. If this one is already answered, the next one in story order. */
  const nextGap = asked && (askedAt >= 0 ? gaps[askedAt + 1] ?? (askedAt > 0 ? gaps[0] : undefined)
    : gaps.find((g) => map.steps.indexOf(g.step) > at || (g.step.id === asked.step.id && RULES.indexOf(g.rule) > RULES.indexOf(asked.rule))) ?? gaps[0])
  const askedKey = asked ? `${asked.step.id}|${asked.rule.id}` : null
  useEffect(() => {
    if (at < 0 || !view.host || open) return
    const key = (e: KeyboardEvent) => {
      if (askedKey && e.key !== 'Escape') return
      if (e.key === 'ArrowRight') walk(at + 1)
      else if (e.key === 'ArrowLeft') walk(at - 1)
      else if (e.key === 'Escape') walk(null)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [at, view.host, walk, open, askedKey])
  useEffect(() => {
    if (meta.focus) document.querySelector(askedKey ? `[data-rule="${askedKey}"]` : `[data-near="${meta.focus}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [meta.focus, askedKey])

  /* While walking the map, keep what people are adding in sight. */
  const newest = [...view.fresh].at(-1)
  const walking = at >= 0
  useEffect(() => {
    if (newest && walking) document.querySelector(`[data-card="${newest}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [newest, walking])

  /* Columns: where the story begins, one per step (or one empty column per bare activity), then where it ends. */
  let col = 2
  const groups = map.groups.map((g) => {
    const from = col
    const cols: { step: Card | null; col: number }[] = g.steps.length ? g.steps.map((step) => ({ step, col: col++ })) : [{ step: null, col: col++ }]
    return { ...g, from, to: col, cols }
  })
  const endCol = col
  const columns = groups.flatMap((g) => g.cols)
  /** Release lines start below the steps, or below the agent layer when it's on. */
  const firstBand = agents ? 4 + RULES.length : 3
  const bands: (Release | null)[] = [...map.releases, null]
  const sticky = (card: Card) => (
    <Sticky key={card.id} card={card} view={view} dim={!!only && (card.kind === 'rule' || card.color !== only)} lifted={dragging?.card.id === card.id} drop={dragging?.drop} grab={card.kind === 'rule' ? undefined : grab} onOpen={openCard} />
  )
  const opened = open && typeof open === 'object' && 'card' in open ? view.cards.get(open.card) : undefined
  const joinUrl = info ? `${location.origin}/join/${info.joinCode}` : ''
  const empty = !map.steps.length && !map.groups.length

  return (
    <div className="wall">
      <header className="bar">
        <button className="quiet" onClick={() => go('/')}>Maps</button>
        <h1>{meta.title}</h1>
        {view.status !== 'live' && <span className="signal" role="status">Reconnecting. Changes will save when you’re back.</span>}
        <div className="filters" role="group" aria-label="Show one colour">
          {NOTE_COLORS.map((c) => (
            <button key={c} className={`filter c-${c}`} aria-pressed={only === c} onClick={() => setOnly(only === c ? null : c)}>{meta.legend[c]}</button>
          ))}
        </div>
        <div className="zoom" role="group" aria-label="Zoom" hidden={sorting}>
          <button aria-label="Zoom out" onClick={() => setZoom(Math.max(0.4, zoom - 0.1))}>−</button>
          <button onClick={() => setZoom(null)}>Fit</button>
          <button aria-label="Zoom in" onClick={() => setZoom(Math.min(2, zoom + 0.1))}>+</button>
        </div>
        {map.steps.length > 0 && <button aria-pressed={sorting} onClick={() => setSorting(!sorting)}>{sorting ? 'Back to the map' : 'Themes'}</button>}
        {view.host && !sorting && at < 0 && map.steps.length > 0 && <button onClick={() => walk(0)}>Walk the map</button>}
        <button onClick={() => setOpen('settings')}>{view.host ? 'Settings' : 'Export and people'}</button>
        <button onClick={() => setSide(!side)} aria-expanded={side}>{side ? 'Hide side panel' : `Side panel${map.tray.length ? ` (${map.tray.length})` : ''}`}</button>
      </header>

      <div className="wall-main">
        {sorting && <Themes view={view} sticky={sticky} over={dragging?.drop?.zone} onOpen={openCard} onAdd={() => setOpen({ draft: { kind: 'theme', parent: null, release: null } })} />}
        <div className="scroller" ref={frame} hidden={sorting}>
          <div className="map" ref={content} style={{ zoom, '--cols': endCol - 2 } as CSSProperties}>
            <div className="people-row">
              {map.personas.map((p) => <button key={p.id} className="card k-persona" onClick={() => setOpen({ card: p.id })}>{p.text}</button>)}
              <button className="ghost" onClick={() => setOpen({ draft: { kind: 'persona', parent: null, release: null } })}>Add a person</button>
            </div>

            {empty ? (
              <div className="start">
                <h2>Start with the story, left to right</h2>
                <p>What does someone do first? And then? Add each step as a few words that start with a verb. Get to the end before you add detail.</p>
                <button className="primary" onClick={() => setOpen({ draft: { kind: 'step', parent: null, release: null } })}>Add the first step</button>
              </div>
            ) : (
              <div className="grid">
                {groups.map((g) => (
                  <Fragment key={g.activity?.id ?? 'loose'}>
                    <div
                      className={dropClass('cell activity-cell', dragging?.drop, g.activity ? 'activity' : `step|`, g.activity?.id)}
                      style={{ gridColumn: `${g.from} / ${g.to}`, gridRow: 1 }}
                      data-zone={dragging?.card.kind === 'step' ? `step|${g.activity?.id ?? ''}` : 'activity'} data-near={g.activity?.id}
                    >
                      {g.activity ? (
                        <button className={`card k-activity${dragging?.card.id === g.activity.id ? ' lifted' : ''}`} onPointerDown={grab(g.activity)} onClick={() => openCard(g.activity!)}>
                          <span>{g.activity.text}</span>
                          {g.activity.personas.length > 0 && <small>{g.activity.personas.map((p) => view.cards.get(p)?.text).filter(Boolean).join(', ')}</small>}
                        </button>
                      ) : <p className="loose">Steps not grouped yet. Drag them onto an activity.</p>}
                      {g.activity && <button className="ghost small" onClick={() => setOpen({ draft: { kind: 'step', parent: g.activity!.id, release: null } })}>Add step</button>}
                    </div>
                    {g.cols.map(({ step, col }) => (
                      <div
                        key={col} className={dropClass('cell step-cell', dragging?.drop, `step|${g.activity?.id ?? ''}`, step?.id)}
                        style={{ gridColumn: col, gridRow: 2 }} data-zone={`step|${g.activity?.id ?? ''}`} data-near={step?.id}
                      >
                        {step && (
                          <button className={`card k-step${dragging?.card.id === step.id ? ' lifted' : ''}${meta.focus === step.id ? ' focus' : ''}${view.fresh.has(step.id) ? ' fresh' : ''}${agents ? ' by' : ''}`} onPointerDown={grab(step)} onClick={() => openCard(step)}><span>{step.text}</span>{agents && <DoneBy step={step} />}</button>
                        )}
                      </div>
                    ))}
                  </Fragment>
                ))}
                <div className="step-back" />
                <button className="post begin" style={{ gridColumn: 1, gridRow: 2 }} disabled={!view.host} onClick={() => setOpen('settings')}><b>Begins</b>{meta.begins}</button>
                <button className="post end" style={{ gridColumn: endCol, gridRow: 2 }} disabled={!view.host} onClick={() => setOpen('settings')}><b>Ends</b>{meta.ends}</button>
                <div className="cell add-backbone" style={{ gridColumn: endCol, gridRow: 1 }}>
                  <button className="ghost small" onClick={() => setOpen({ draft: { kind: 'activity', parent: null, release: null } })}>Add activity</button>
                  <button className="ghost small" onClick={() => setOpen({ draft: { kind: 'step', parent: null, release: null } })}>Add loose step</button>
                </div>

                {agents && <>
                  <div className="tape agent" style={{ gridRow: 3 }}>
                    <span className="tape-label"><strong>Agent layer</strong> What the agent may do, and when a person takes over</span>
                    <span className="count">{gaps.length ? many(gaps.length, 'gap') : map.steps.some(hasAgent) ? 'No gaps' : ''}</span>
                  </div>
                  {RULES.map((r, i) => <div key={r.id} className="rule-head" style={{ gridRow: 4 + i }}><strong>{r.name}</strong>{r.hint}</div>)}
                  {columns.map(({ step, col }) => step && (hasAgent(step) ? RULES.map((r, i) => {
                    const agreed = map.rules(step.id, r.id)
                    const add = () => setOpen({ draft: { kind: 'rule', rule: r.id, parent: step.id, release: null } })
                    return (
                      <div key={`${step.id}|${r.id}`} className={`cell note-cell rule-cell${askedKey === `${step.id}|${r.id}` ? ' asked' : ''}`} style={{ gridColumn: col, gridRow: 4 + i }} data-rule={`${step.id}|${r.id}`}>
                        {agreed.map(sticky)}
                        {!agreed.length && <button className="gap" onClick={() => (view.host ? ask(step.id, r.id) : add())}>Nothing agreed yet<span>{view.host ? 'Ask the room' : 'Add it'}</span></button>}
                        <button className="ghost add-note" aria-label={`Add a ${r.name.toLowerCase()} for ${step.text}`} onClick={add}>+</button>
                      </div>
                    )
                  }) : <p key={step.id} className="by-person" style={{ gridColumn: col, gridRow: `4 / ${firstBand}` }}>A person does this</p>))}
                </>}

                {bands.map((release, i) => {
                  const row = firstBand + i * 2
                  const count = columns.reduce((n, c) => n + (c.step ? map.cell(c.step.id, release?.id ?? null).length : 0), 0)
                  return (
                    <Fragment key={release?.id ?? 'none'}>
                      {map.releases.length > 0 && (
                        <div className={release ? 'tape' : 'tape none'} style={{ gridRow: row }}>
                          {release
                            ? <button disabled={!view.host} onClick={() => setOpen({ release })}><strong>{release.name}</strong><span>{release.outcome || (view.host ? 'Add the outcome you’re after' : '')}</span></button>
                            : <span className="tape-label">Not in a release yet</span>}
                          <span className="count">{count === 1 ? '1 sticky' : `${count} stickies`}</span>
                        </div>
                      )}
                      {columns.map(({ step, col }) => step && (
                        <div
                          key={step.id} className={`cell note-cell${dragging?.drop?.zone === `note|${step.id}|${release?.id ?? ''}` ? ' over' : ''}${meta.focus === step.id ? ' focus' : ''}`}
                          style={{ gridColumn: col, gridRow: row + 1 }} data-zone={`note|${step.id}|${release?.id ?? ''}`}
                        >
                          {map.cell(step.id, release?.id ?? null).map(sticky)}
                          <button className="ghost add-note" aria-label={`Add a sticky under ${step.text}${release ? ` in ${release.name}` : ''}`} onClick={() => setOpen({ draft: { kind: 'note', parent: step.id, release: release?.id ?? null } })}>+</button>
                        </div>
                      ))}
                    </Fragment>
                  )
                })}
              </div>
            )}
            {view.host && !empty && <button className="ghost add-release" onClick={() => setOpen({ release: null })}>Add a release line</button>}
          </div>
        </div>

        {side && (
          <aside>
            {sorting ? <section className="tray"><h2>Finding themes</h2><p>Read the stickies, then group the ones that say the same thing. Name each group with what they say together, and vote on the themes that matter most. Anyone can move a sticky, here or on their phone.</p></section> : <section className="tray" data-zone="note||">
              {agents && <div className="gaps">
                <h2>Gap check{gaps.length > 0 && ` (${gaps.length})`}</h2>
                {!map.steps.some(hasAgent) ? <p>{view.host ? 'Click a step an AI agent will do, and choose Agent or Both.' : 'The host hasn’t given any steps to an agent yet.'}</p>
                  : !gaps.length ? <p>Every agent step has a goal, a guardrail, a hand-off and a recovery.</p>
                  : <ul>{gaps.map((g) => (
                    <li key={`${g.step.id}|${g.rule.id}`}><span><strong>{g.step.text}</strong>No {g.rule.name.toLowerCase()} yet</span>
                      {view.host && <button onClick={() => ask(g.step.id, g.rule.id)} aria-pressed={askedKey === `${g.step.id}|${g.rule.id}`}>Ask</button>}
                    </li>
                  ))}</ul>}
                {map.steps.some(hasAgent) && <button onClick={() => download(`${fileName(meta.title)}.storymap.md`, toStorymapMd({ meta, cards: view.cards.values(), releases: view.releases.values() }), 'text/markdown')}>Download for an agent</button>}
              </div>}
              <h2>To place{map.tray.length > 0 && ` (${map.tray.length})`}</h2>
              {map.tray.length ? <div className="tray-list">{map.tray.map(sticky)}</div> : <p>Stickies that aren’t under a step yet wait here. Drag them onto the map.</p>}
            </section>}
            {info && (
              <section className="join">
                <button className="qr-button" onClick={() => setOpen('join')} aria-label="Show the join code larger"><Qr url={joinUrl} /></button>
                <div><h2>Join on your phone</h2><p>Scan this, or go to <b>{location.host}</b> and enter <b className="code-text">{spaced(info.joinCode)}</b></p></div>
              </section>
            )}
            <section className="here">
              <h2>{view.people.length === 1 ? '1 person here' : `${view.people.length} people here`}</h2>
              <p>{view.people.map((p) => p.name).join(', ')}</p>
            </section>
          </aside>
        )}
      </div>

      {at >= 0 && (
        <div className="walk" role="region" aria-label="Walk the map">
          {asked ? <p><span>{asked.step.text}</span><strong>{asked.rule.ask}</strong></p>
            : <p><span>Step {at + 1} of {map.steps.length}</span><strong>{map.steps[at]!.text}</strong></p>}
          {view.host && asked && <>
            {nextGap && <button className="primary" onClick={() => ask(nextGap.step.id, nextGap.rule.id)}>Next gap</button>}
            <button onClick={() => walk(null)}>Stop</button>
          </>}
          {view.host && !asked && <>
            <button disabled={at === 0} onClick={() => walk(at - 1)}>Back</button>
            <button className="primary" disabled={at === map.steps.length - 1} onClick={() => walk(at + 1)}>Next step</button>
            <button onClick={() => walk(null)}>Stop</button>
          </>}
        </div>
      )}

      {dragging && (
        <div className={`card drag ${dragging.card.kind === 'note' ? `c-${dragging.card.color}` : `k-${dragging.card.kind}`}`} style={{ left: dragging.x - dragging.dx, top: dragging.y - dragging.dy, width: dragging.width, fontSize: `${15 * zoom}px` }}>{dragging.card.text}</div>
      )}

      {opened && <CardDialog key={opened.id} live={live} view={view} card={opened} onClose={() => setOpen(null)} />}
      {open && typeof open === 'object' && 'draft' in open && <CardDialog live={live} view={view} draft={open.draft} onClose={() => setOpen(null)} />}
      {open && typeof open === 'object' && 'release' in open && <ReleaseDialog live={live} view={view} release={open.release} onClose={() => setOpen(null)} />}
      {open === 'settings' && <Settings live={live} view={view} info={info} onInfo={onInfo} onPhone={onPhone} onClose={() => setOpen(null)} />}
      {open === 'join' && info && (
        <button className="join-large" autoFocus onClick={() => setOpen(null)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(null) }}>
          <Qr url={joinUrl} />
          <span>{location.host}</span><strong className="code-text">{spaced(info.joinCode)}</strong><small>Click anywhere to go back to the map</small>
        </button>
      )}
    </div>
  )
}

/** The converging step: the room sorts stickies into themes and names what each one says. */
function Themes({ view, sticky, over, onOpen, onAdd }: { view: View; sticky: (c: Card) => ReactNode; over?: string; onOpen: (c: Card) => void; onAdd: () => void }) {
  const { themes, unsorted } = view.map
  const lane = (id: string, head: ReactNode, notes: Card[]) => (
    <section key={id} className={`theme-lane${over === `note|theme|${id}` ? ' over' : ''}`} data-zone={`note|theme|${id}`}>
      {head}
      <div className="theme-notes">{notes.map(sticky)}</div>
    </section>
  )
  return (
    <div className="themes">
      {lane('', <h2>Not in a theme yet ({unsorted.length})</h2>, unsorted)}
      <div className="theme-lanes">{themes.map(({ theme, notes }) => lane(theme.id, (
        <button className="card k-theme" onClick={() => onOpen(theme)}>
          <span>{theme.text}</span>
          <small>{notes.length === 1 ? '1 sticky' : `${notes.length} stickies`}{theme.votes.length > 0 && <b className="votes">{theme.votes.length === 1 ? '1 vote' : `${theme.votes.length} votes`}</b>}</small>
        </button>
      ), notes))}<button className="ghost" onClick={onAdd}>Add a theme</button></div>
    </div>
  )
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Along the foot of a step: a person, an agent, or both. */
function DoneBy({ step }: { step: Card }) {
  const does = mayOf(step).does
  return (
    <span className="done-by">
      {step.who !== 'agent' && <b>Person</b>}
      {hasAgent(step) && <b className="agent">{step.who === 'both' ? <span aria-label={does}>Agent</span> : does}</b>}
    </span>
  )
}

const spaced = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`

function dropClass(base: string, drop: Drop | null | undefined, zone: string, id?: string) {
  if (!drop || drop.zone !== zone) return base
  if (!id || drop.near !== id) return drop.near ? base : `${base} over`
  return `${base} ${drop.after ? 'drop-right' : 'drop-left'}`
}

function Sticky({ card, view, dim, lifted, drop, grab, onOpen }: {
  card: Card; view: View; dim: boolean; lifted: boolean; drop?: Drop | null
  grab?: ReturnType<typeof useDrag>['grab']; onOpen: (c: Card) => void
}) {
  const line = drop?.near === card.id ? (drop.after ? ' drop-below' : ' drop-above') : ''
  const cls = `card ${paper(card)}${dim ? ' dim' : ''}${lifted ? ' lifted' : ''}${card.done ? ' done' : ''}${view.fresh.has(card.id) ? ' fresh' : ''}${line}`
  return (
    <button className={cls} data-card={card.id} onPointerDown={grab?.(card)} onClick={() => onOpen(card)}>
      <span>{card.text}</span>
      <small>
        {view.fresh.has(card.id) ? card.authorName : card.kind === 'note' && card.color !== 'yellow' && view.meta.legend[card.color]}
        {card.votes.length > 0 && <b className="votes" aria-label={`${card.votes.length} votes`}>{card.votes.length <= 5 ? '●'.repeat(card.votes.length) : `● ${card.votes.length}`}</b>}
      </small>
    </button>
  )
}

/** Fits the whole width of the map on the shared screen until someone zooms by hand. */
function useZoom() {
  const frame = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  const [manual, setZoom] = useState<number | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const room = frame.current?.clientWidth ?? 0
      const wide = Number(getComputedStyle(content.current!).getPropertyValue('--cols')) * 160 + 290
      if (room) setFit(Math.max(0.5, Math.min(1.3, Math.floor((room / wide) * 100) / 100)))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(frame.current!)
    const cols = new MutationObserver(measure)
    cols.observe(content.current!, { attributes: true, attributeFilter: ['style'] })
    return () => { watch.disconnect(); cols.disconnect() }
  }, [])
  return { frame, content, zoom: manual ?? fit, setZoom }
}
