import { useEffect, useState } from 'react'
import { api, why, type BoardListing, type User } from './api'
import { go } from './bits'

export function Home({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [boards, setBoards] = useState<BoardListing[]>()
  const [title, setTitle] = useState('')
  const [example, setExample] = useState(false)
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState('')
  useEffect(() => { api<BoardListing[]>('boards').then(setBoards, (e) => setProblem(why(e))) }, [])

  return (
    <main className="home">
      <header>
        <h1>Your story maps</h1>
        <p>{user.name} <button className="quiet" onClick={async () => { await api('auth/sign-out', { body: {} }).catch(() => {}); onSignOut() }}>Sign out</button></p>
      </header>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <div className="home-forms">
        <form className="pad c-yellow" onSubmit={async (e) => {
          e.preventDefault()
          try {
            const { id } = await api<{ id: string }>('boards', { body: { title } })
            if (example) sessionStorage.setItem(`storywall:example:${id}`, '1')
            go(`/map/${id}`)
          } catch (x) { setProblem(why(x)) }
        }}>
          <label htmlFor="title">Whose story are you telling?</label>
          <input id="title" required maxLength={80} placeholder="A parent books a clinic visit" value={title} onChange={(e) => setTitle(e.target.value)} />
          <label className="check"><input type="checkbox" checked={example} onChange={(e) => setExample(e.target.checked)} /> Fill it with an example to try things out</label>
          <button className="primary">Start a map</button>
        </form>
        <form className="join-form" onSubmit={(e) => { e.preventDefault(); go(`/join/${code.replace(/[^a-z0-9]/gi, '').toUpperCase()}`) }}>
          <label htmlFor="join">Joining someone else’s map?</label>
          <input id="join" required placeholder="Code on their screen" autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
          <button>Join map</button>
        </form>
      </div>
      {boards?.length === 0 && <p className="empty">Maps you start or join will be listed here.</p>}
      <ul className="maps">
        {boards?.map((b) => (
          <li key={b.id}><a href={`/map/${b.id}`} onClick={(e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); go(`/map/${b.id}`) } }}>
            <strong>{b.title}</strong><span>{b.mine ? 'You’re the host' : `Hosted by ${b.host}`}, started {new Date(b.createdAt).toLocaleDateString()}</span>
          </a></li>
        ))}
      </ul>
    </main>
  )
}
