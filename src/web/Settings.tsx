import { useEffect, useState } from 'react'
import { MAX_GROUPS, NOTE_COLORS } from '../shared/model'
import { toCsv, toStorymapMd } from '../shared/export'
import { api, why, type BoardInfo, type Member } from './api'
import { Dialog, download, fileName, go, toast } from './bits'
import { attempt } from './CardDialog'
import type { Live, View } from './live'

export function Settings({ live, view, info, onInfo, onPhone, onClose }: { live: Live; view: View; info?: BoardInfo; onInfo: (i: BoardInfo) => void; onPhone: () => void; onClose: () => void }) {
  const [meta, setMeta] = useState(view.meta)
  const [members, setMembers] = useState<Member[]>([])
  const [sure, setSure] = useState('')
  /** Hidden at first: this is often open on a screen the whole room can see. */
  const [emails, setEmails] = useState(false)
  const path = `boards/${live.board}`
  useEffect(() => { api<Member[]>(`${path}/members`).then(setMembers, (e) => toast(why(e))) }, [path])

  const board = { meta: view.meta, cards: view.cards.values(), releases: view.releases.values() }
  const file = fileName(view.meta.title)
  const relink = async (request: Promise<{ joinCode: string }>, said: string) => {
    try {
      const { joinCode } = await request
      if (info) onInfo({ ...info, joinCode })
      toast(said)
      return true
    } catch (e) { toast(why(e)); return false }
  }

  return (
    <Dialog title={view.host ? 'Settings' : 'Export and people'} onClose={onClose} wide>
      {view.host && (
        <form onSubmit={(e) => {
          e.preventDefault()
          const { title, begins, ends, legend, groups, agents } = meta
          void attempt(live.do({ op: 'meta.edit', title, begins, ends, legend, agents: !!agents, ...(groups && { groups }) }))
          onClose()
        }}>
          <label>Map name<input required maxLength={80} value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></label>
          <div className="row">
            <label>The story begins when<input maxLength={120} placeholder="A shelf needs putting up" value={meta.begins} onChange={(e) => setMeta({ ...meta, begins: e.target.value })} /></label>
            <label>It ends when<input maxLength={120} placeholder="The drill is back on its hook" value={meta.ends} onChange={(e) => setMeta({ ...meta, ends: e.target.value })} /></label>
          </div>
          <fieldset className="legend-edit"><legend>What the colours mean</legend>
            {NOTE_COLORS.map((c) => (
              <label key={c}><span className={`chip c-${c}`} /><span className="sr">{c}</span><input required maxLength={30} value={meta.legend[c]} onChange={(e) => setMeta({ ...meta, legend: { ...meta.legend, [c]: e.target.value } })} /></label>
            ))}
          </fieldset>
          <fieldset className="legend-edit"><legend>Groups people speak for</legend>
            <p className="hint">For example landowners, volunteers or scientists. Phones ask each person to pick one, and the report shows which groups raised each theme. Leave this empty if it doesn’t matter.</p>
            {(meta.groups ?? []).map((g, i, all) => (
              <label key={g.id}><span className="sr">Group {i + 1}</span>
                <input maxLength={40} autoFocus={!g.name && i === all.length - 1} value={g.name} onChange={(e) => setMeta({ ...meta, groups: all.map((x) => (x.id === g.id ? { ...x, name: e.target.value } : x)) })} />
                <button type="button" className="quiet" aria-label={`Remove ${g.name || 'this group'}`} onClick={() => setMeta({ ...meta, groups: all.filter((x) => x.id !== g.id) })}>Remove</button>
              </label>
            ))}
            {(meta.groups?.length ?? 0) < MAX_GROUPS && <button type="button" onClick={() => setMeta({ ...meta, groups: [...(meta.groups ?? []), { id: crypto.randomUUID(), name: '' }] })}>Add a group</button>}
          </fieldset>
          <fieldset className="checks"><legend>Agent layer</legend>
            <label className="check"><input type="checkbox" checked={!!meta.agents} onChange={(e) => setMeta({ ...meta, agents: e.target.checked })} />Plan which steps an AI agent does</label>
            <p className="hint">Adds four rows for each agent step: goal, guardrail, hand-off and recovery. Turning it off hides them and keeps what people said.</p>
          </fieldset>
          <footer><button className="primary">Save settings</button></footer>
        </form>
      )}
      <section>
        <h3>Take it with you</h3>
        <div className="row">
          <button className="primary" onClick={() => go(`/map/${live.board}/report`)}>Workshop report</button>
          <button onClick={() => download(`${file}.storymap.md`, toStorymapMd(board), 'text/markdown')}>Story map file (.md)</button>
          <button onClick={() => download(`${file}.csv`, toCsv(board), 'text/csv')}>Spreadsheet (.csv)</button>
        </div>
        <p>The report is a short draft for Word or PDF, with every sticky in an appendix. The story map file opens in Jeff Patton’s Story Mapping plugin for Claude.{view.meta.agents && ' It includes the agent layer, so you can give it to Claude or another agent to work from.'}</p>
      </section>
      <section>
        <h3>People</h3>
        <ul className="members">
          {members.map((m) => (
            <li key={m.id}><span>{m.name || 'No name yet'}{m.host && ' (host)'}{emails && m.email && <small>{m.email}</small>}</span>
              {view.host && !m.host && (sure === m.id
                ? <button className="danger" onClick={async () => { if (await relink(api(`${path}/members/${m.id}`, { method: 'DELETE' }), `Removed ${m.name}. The join link has changed.`)) setMembers(members.filter((x) => x.id !== m.id)) }}>Remove and change link</button>
                : <button className="quiet" onClick={() => setSure(m.id)}>Remove</button>)}
            </li>
          ))}
        </ul>
        {view.host && <div className="row"><button onClick={() => setEmails(!emails)}>{emails ? 'Hide emails' : 'Show emails'}</button><button onClick={() => void relink(api(`${path}/new-link`, { body: {} }), 'The old join link has stopped working.')}>Change the join link</button></div>}
      </section>
      <section className="row">
        <button onClick={onPhone}>Use the phone view here</button>
        {view.host && (sure === 'map'
          ? <button className="danger" onClick={async () => { try { await api(path, { method: 'DELETE' }); go('/') } catch (e) { toast(why(e)) } }}>Delete for everyone, for good</button>
          : <button className="quiet" onClick={() => setSure('map')}>Delete this map</button>)}
      </section>
    </Dialog>
  )
}
