import '@fontsource-variable/bricolage-grotesque/standard.css'
import './style.css'
import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, ApiError, why, type Config, type User } from './api'
import { BoardPage } from './BoardPage'
import { Home } from './Home'
import { AskName, SignIn } from './SignIn'
import { isSetUp, Setup } from './Setup'
import { Notice, go, usePath } from './bits'

function App() {
  const path = usePath()
  const [config, setConfig] = useState<Config>()
  const [user, setUser] = useState<User | null>()
  const [problem, setProblem] = useState('')

  const load = useCallback(async () => {
    setProblem('')
    try {
      const c = await api<Config>('config')
      const s = isSetUp(c) ? await api<{ user: User } | null>('auth/get-session') : null
      setConfig(c)
      setUser(s?.user ?? null)
    } catch (e) { setProblem(why(e)) }
  }, [])
  useEffect(() => { void load() }, [load])

  if (problem) return <Notice title="Can’t open Storywall" text={problem} action="Try again" onAction={load} />
  if (!config || user === undefined) return <div className="blank" aria-busy="true" />

  if (!isSetUp(config)) return <Setup config={config} onCheck={load} />

  const joining = path.match(/^\/join\/([A-Za-z0-9]+)$/)?.[1]
  if (!user) return <SignIn config={config} joining={!!joining || path.startsWith('/map/')} onDone={load} />
  if (!user.name.trim()) return <AskName onDone={load} />
  if (joining) return <Join code={joining} />
  const [, board, report] = path.match(/^\/map\/([0-9a-f-]{36})(\/report)?$/) ?? []
  if (board) return <BoardPage key={board} id={board} user={user} config={config} report={!!report} />
  return <Home user={user} onSignOut={load} />
}

function Join({ code }: { code: string }) {
  const [problem, setProblem] = useState('')
  useEffect(() => {
    api<{ id: string }>(`join/${code}`, { method: 'POST', body: {} })
      .then(({ id }) => go(`/map/${id}`, true))
      .catch((e) => setProblem(e instanceof ApiError ? e.message : why(e)))
  }, [code])
  if (problem) return <Notice title="Can’t join this map" text={problem} action="See your maps" onAction={() => go('/')} />
  return <div className="blank" aria-busy="true" />
}

createRoot(document.getElementById('root')!).render(<App />)
