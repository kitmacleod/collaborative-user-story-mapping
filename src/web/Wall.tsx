import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { NOTE_COLORS, type Card, type NoteColor, type Release } from '../shared/model'
import type { BoardInfo } from './api'
import { Qr, go } from './bits'
import { attempt, CardDialog, type Draft } from './CardDialog'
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
  useEffect(() => {
    if (at < 0 || !view.host || open) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') walk(at + 1)
      else if (e.key === 'ArrowLeft') walk(at - 1)
      else if (e.key === 'Escape') walk(null)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [at, view.host, walk, open])
  useEffect(() => {
    if (meta.focus) document.querySelector(`[data-near="${meta.focus}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [meta.focus])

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
  const bands: (Release | null)[] = [...map.releases, null]
  const sticky = (card: Card) => (
    <Sticky key={card.id} card={card} view={view} dim={!!only && card.color !== only} lifted={dragging?.card.id === card.id} drop={dragging?.drop} grab={grab} onOpen={openCard} />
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
                          <button className={`card k-step${dragging?.card.id === step.id ? ' lifted' : ''}${meta.focus === step.id ? ' focus' : ''}${view.fresh.has(step.id) ? ' fresh' : ''}`} onPointerDown={grab(step)} onClick={() => openCard(step)}>{step.text}</button>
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

                {bands.map((release, i) => {
                  const row = 3 + i * 2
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
          <p><span>Step {at + 1} of {map.steps.length}</span><strong>{map.steps[at]!.text}</strong></p>
          {view.host && <>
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

const spaced = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`

function dropClass(base: string, drop: Drop | null | undefined, zone: string, id?: string) {
  if (!drop || drop.zone !== zone) return base
  if (!id || drop.near !== id) return drop.near ? base : `${base} over`
  return `${base} ${drop.after ? 'drop-right' : 'drop-left'}`
}

function Sticky({ card, view, dim, lifted, drop, grab, onOpen }: {
  card: Card; view: View; dim: boolean; lifted: boolean; drop?: Drop | null
  grab: ReturnType<typeof useDrag>['grab']; onOpen: (c: Card) => void
}) {
  const line = drop?.near === card.id ? (drop.after ? ' drop-below' : ' drop-above') : ''
  const cls = `card c-${card.color}${dim ? ' dim' : ''}${lifted ? ' lifted' : ''}${card.done ? ' done' : ''}${view.fresh.has(card.id) ? ' fresh' : ''}${line}`
  return (
    <button className={cls} data-card={card.id} onPointerDown={grab(card)} onClick={() => onOpen(card)}>
      <span>{card.text}</span>
      <small>
        {view.fresh.has(card.id) ? card.authorName : card.color !== 'yellow' && view.meta.legend[card.color]}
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
