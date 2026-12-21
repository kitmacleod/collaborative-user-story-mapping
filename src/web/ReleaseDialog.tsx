import { useState } from 'react'
import type { Release } from '../shared/model'
import { Dialog, toast } from './bits'
import { attempt } from './CardDialog'
import type { Live, View } from './live'

export function ReleaseDialog({ live, view, release, onClose }: { live: Live; view: View; release: Release | null; onClose: () => void }) {
  const [name, setName] = useState(release?.name ?? '')
  const [outcome, setOutcome] = useState(release?.outcome ?? '')
  const shift = (by: -1 | 1) => {
    const row = view.map.releases
    const at = row.findIndex((r) => r.id === release!.id)
    const near = row[at + by]
    if (!near) return toast(by < 0 ? 'It’s already first.' : 'It’s already last.')
    const beyond = row[at + 2 * by]?.pos ?? near.pos + by
    void attempt(live.do({ op: 'release.edit', id: release!.id, pos: (near.pos + beyond) / 2 }))
  }
  return (
    <Dialog title={release ? 'Release' : 'Add a release line'} onClose={onClose}>
      <form onSubmit={(e) => {
        e.preventDefault()
        void attempt(live.do(release ? { op: 'release.edit', id: release.id, name, outcome } : { op: 'release.add', id: crypto.randomUUID(), name, outcome }))
        onClose()
      }}>
        <label>Name<input required maxLength={60} autoFocus placeholder="One clinic first" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Outcome: what will people be able to do, and how does it help them?
          <textarea rows={2} maxLength={160} placeholder="Parents book a visit without phoning" value={outcome} onChange={(e) => setOutcome(e.target.value)} />
        </label>
        {release && <div className="row"><button type="button" onClick={() => shift(-1)}>Move up</button><button type="button" onClick={() => shift(1)}>Move down</button></div>}
        <footer>
          {release && <button type="button" className="danger" onClick={() => {
            void attempt(live.do({ op: 'release.delete', id: release.id })).then((ok) => {
              if (ok) toast(`Deleted “${release.name}”. Its stickies are still on the map.`, 'Undo', () => void attempt(live.do({ op: 'release.restore', id: release.id })))
            })
            onClose()
          }}>Delete</button>}
          <button className="primary">{release ? 'Save' : 'Add release'}</button>
        </footer>
      </form>
    </Dialog>
  )
}
