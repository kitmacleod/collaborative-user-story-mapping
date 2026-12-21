import { useState, type FormEvent } from 'react'
import { api, why, type Config } from './api'

export function SignIn({ config, joining, onDone }: { config: Config; joining: boolean; onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(new URLSearchParams(location.search).has('error') ? 'That sign-in didn’t finish. Try again, or use another way.' : '')

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setProblem('')
    try { await work() } catch (e) { setProblem(why(e)) }
    setBusy(false)
  }
  const social = (provider: 'google' | 'github') => run(async () => {
    const back = location.pathname
    const { url } = await api<{ url: string }>('auth/sign-in/social', { body: { provider, callbackURL: back, errorCallbackURL: `${back}?error=1` } })
    location.assign(url)
  })
  const send = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await api('auth/email-otp/send-verification-otp', { body: { email: email.trim(), type: 'sign-in' } })
      setSent(true)
    })
  }
  const check = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await api('auth/sign-in/email-otp', { body: { email: email.trim(), otp: code.trim() } })
      onDone()
    })
  }
  const none = !config.google && !config.github && !config.email

  return (
    <main className="signin">
      <div className="pad c-yellow">
        <h1>{joining ? 'You’re joining a story map' : 'Tell the story together, one sticky at a time'}</h1>
        <p>{joining ? 'Sign in, then talk into your phone. Each point lands on the shared screen as a sticky.' : 'Put the map on a shared screen. Everyone adds to it by talking into their phone.'}</p>
      </div>
      <div className="signin-ways">
        {!sent && <>
          {config.google && <button className="big" disabled={busy} onClick={() => social('google')}>Continue with Google</button>}
          {config.github && <button className="big" disabled={busy} onClick={() => social('github')}>Continue with GitHub</button>}
          {config.email && (
            <form onSubmit={send}>
              <label htmlFor="email">Email</label>
              <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="big primary" disabled={busy}>Email me a code</button>
            </form>
          )}
          {none && <p>No way to sign in is set up yet. The README lists the settings for Google, GitHub and email.</p>}
        </>}
        {sent && (
          <form onSubmit={check}>
            <label htmlFor="code">{config.dev ? 'Test mode: the code is 123456' : `Enter the 6-digit code we sent to ${email.trim()}`}</label>
            <input id="code" className="code" required inputMode="numeric" autoComplete="one-time-code" pattern="\s*[0-9]{6}\s*" maxLength={8} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="big primary" disabled={busy}>Sign in</button>
            <button type="button" className="quiet" onClick={() => { setSent(false); setCode(''); setProblem('') }}>Use another email or get a new code</button>
          </form>
        )}
        {problem && <p className="problem" role="alert">{problem}</p>}
      </div>
    </main>
  )
}

/** People who sign in by email have no name yet, and stickies show who wrote them. */
export function AskName({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [problem, setProblem] = useState('')
  return (
    <main className="signin">
      <div className="pad c-green">
        <h1>What should people call you?</h1>
        <p>Your name goes on the stickies you add.</p>
      </div>
      <form className="signin-ways" onSubmit={async (e) => {
        e.preventDefault()
        try { await api('auth/update-user', { body: { name: name.trim() } }); onDone() } catch (x) { setProblem(why(x)) }
      }}>
        <label htmlFor="name">Your name</label>
        <input id="name" required maxLength={40} pattern=".*\S.*" autoComplete="given-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <button className="big primary">Save name</button>
        {problem && <p className="problem" role="alert">{problem}</p>}
      </form>
    </main>
  )
}
