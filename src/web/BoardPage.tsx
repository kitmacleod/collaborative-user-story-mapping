import { useEffect, useMemo, useState } from 'react'
import type { Screen } from '../shared/model'
import { api, why, type BoardInfo, type Config, type User } from './api'
import { Notice, Toasts, go, toast } from './bits'
import { addExample } from './example'
import { Live, useLive } from './live'
import { Phone } from './Phone'
import { ReportPage } from './ReportPage'
import { Wall } from './Wall'

const narrow = () => matchMedia('(max-width: 760px), (max-height: 480px) and (pointer: coarse)').matches

export function BoardPage({ id, user, config, report }: { id: string; user: User; config: Config; report: boolean }) {
  const [screen, setScreen] = useState<Screen>(() => (narrow() ? 'phone' : 'wall'))
  const [info, setInfo] = useState<BoardInfo>()
  const live = useMemo(() => new Live(id, screen, user), [id, screen, user])
  const view = useLive(live)

  useEffect(() => { live.open(); return () => live.close() }, [live])
  useEffect(() => { api<BoardInfo>(`boards/${id}`).then(setInfo, (e) => { if (e.status !== 404) toast(why(e)) }) }, [id])
  useEffect(() => { document.title = view.meta.title ? `${view.meta.title} | Storywall` : 'Storywall' }, [view.meta.title])
  useEffect(() => {
    const key = `storywall:example:${id}`
    if (view.status === 'live' && view.host && sessionStorage.getItem(key)) {
      sessionStorage.removeItem(key)
      addExample(live)
    }
  }, [view.status, view.host, id, live])

  if (view.status === 'gone') return <Notice title="This map isn’t open to you" text={view.why} action="See your maps" onAction={() => go('/')} />
  if (view.status === 'joining') return <div className="blank" aria-busy="true"><p>Opening the map</p></div>
  return <>
    {report ? <ReportPage live={live} view={view} /> : screen === 'phone'
      ? <Phone live={live} view={view} config={config} onWall={() => setScreen('wall')} />
      : <Wall live={live} view={view} info={info} onInfo={setInfo} onPhone={() => setScreen('phone')} />}
    <Toasts />
  </>
}
