import { useState, type ReactNode } from 'react'
import type { Config } from './api'
import { toast, Toasts } from './bits'

const GUIDE = 'https://github.com/kitmacleod/collaborative-user-story-mapping/blob/main/docs/put-it-online.md'

export const isSetUp = (c: Config) => c.hasTables && c.hasKey && (c.google || c.github || c.email)

/** What whoever is putting Storywall online sees until it can be used. It says what is missing, never what is stored. */
export function Setup({ config, onCheck }: { config: Config; onCheck: () => void }) {
  const [key] = useState(() => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))))
  return (
    <main className="setup">
      <h1>Storywall is online. Now finish setting it up.</h1>
      <p>Change these in Cloudflare, then check again. The <a href={GUIDE} target="_blank" rel="noreferrer">step-by-step guide</a> explains each one.</p>
      <ol>
        <Step done={config.hasTables} title="Database tables">
          <p>In Cloudflare, open the D1 database called storywall, go to its Console and run the SQL from the guide.</p>
        </Step>
        <Step done={config.hasKey} title="Key that protects sign-ins">
          <p>Add a secret called <code>BETTER_AUTH_SECRET</code>. Your browser just made up this value, and it hasn’t been sent or saved anywhere:</p>
          <Copy text={key} />
        </Step>
        <Step done={config.google || config.github || config.email} title="A way to sign in">
          <p>GitHub is the quickest. Create a sign-in app there with these two addresses, then add <code>GITHUB_CLIENT_ID</code> and <code>GITHUB_CLIENT_SECRET</code> as secrets.</p>
          <p>Homepage URL</p>
          <Copy text={location.origin} />
          <p>Authorization callback URL</p>
          <Copy text={`${location.origin}/api/auth/callback/github`} />
        </Step>
      </ol>
      <button className="big primary" onClick={onCheck}>Check again</button>
      <Toasts />
    </main>
  )
}

function Step({ done, title, children }: { done: boolean; title: string; children: ReactNode }) {
  return <li><h2>{title}{done && ': done'}</h2>{!done && children}</li>
}

function Copy({ text }: { text: string }) {
  const copy = () => navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Select the text and copy it yourself'))
  return <div className="copy"><code>{text}</code><button onClick={copy}>Copy</button></div>
}
