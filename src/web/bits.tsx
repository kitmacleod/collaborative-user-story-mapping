import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { NOTE_COLORS, RULES, type Card, type Meta, type NoteColor, type Rule } from '../shared/model'

/* ---- Moving between pages ---- */
export function go(path: string, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', path)
  dispatchEvent(new PopStateEvent('popstate'))
}
const onPath = (f: () => void) => { addEventListener('popstate', f); return () => removeEventListener('popstate', f) }
export const usePath = () => useSyncExternalStore(onPath, () => location.pathname)

/* ---- Short messages at the foot of the screen ---- */
interface Toast { id: number; text: string; action?: string; onAction?: () => void }
let toasts: Toast[] = []
const toastListeners = new Set<() => void>()
const setToasts = (next: Toast[]) => { toasts = next; toastListeners.forEach((f) => f()) }
export function toast(text: string, action?: string, onAction?: () => void) {
  const id = Date.now() + Math.random()
  setToasts([...toasts.slice(-2), { id, text, action, onAction }])
  setTimeout(() => setToasts(toasts.filter((t) => t.id !== id)), action ? 8000 : 5000)
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { toastListeners.add(f); return () => toastListeners.delete(f) }, () => toasts)
  return (
    <div className="toasts" role="status">
      {list.map((t) => (
        <div className="toast" key={t.id}>
          <span>{t.text}</span>
          {t.action && <button onClick={() => { t.onAction?.(); setToasts(toasts.filter((x) => x.id !== t.id)) }}>{t.action}</button>}
        </div>
      ))}
    </div>
  )
}

export function Notice({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return (
    <main className="notice">
      <h1>{title}</h1>
      <p>{text}</p>
      <button className="primary" onClick={onAction}>{action}</button>
    </main>
  )
}

/** A modal dialog. Escape, the backdrop and the close button all call onClose. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog
      ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onPointerDown={(e) => { if (e.target === ref.current) onClose() }}
    >
      <div className="dialog-body">
        <header><h2>{title}</h2><button className="quiet" onClick={onClose}>Close</button></header>
        {children}
      </div>
    </dialog>
  )
}

export function Swatches({ value, legend, onChange, disabled }: { value: NoteColor; legend: Meta['legend']; onChange: (c: NoteColor) => void; disabled?: boolean }) {
  return (
    <fieldset className="swatches" disabled={disabled}>
      <legend className="sr">Colour</legend>
      {NOTE_COLORS.map((c) => (
        <label key={c} className={`swatch c-${c}`}>
          <input type="radio" name="color" className="sr" checked={value === c} onChange={() => onChange(c)} />
          {legend[c]}
        </label>
      ))}
    </fieldset>
  )
}

/** The class that gives a card its paper colour. */
export const paper = ({ kind, color, rule }: Pick<Card, 'kind' | 'color' | 'rule'>) =>
  kind === 'note' ? `c-${color}` : kind === 'rule' ? `r-${rule}` : `k-${kind}`

/** Which of the four things to agree about an agent's step. */
export function RulePicker({ value, onChange, disabled }: { value: Rule; onChange: (r: Rule) => void; disabled?: boolean }) {
  return (
    <fieldset className="swatches" disabled={disabled}>
      <legend className="sr">Kind of agent rule</legend>
      {RULES.map((r) => (
        <label key={r.id} className={`swatch r-${r.id}`}>
          <input type="radio" name="rule" className="sr" checked={value === r.id} onChange={() => onChange(r.id)} />
          {r.name}
        </label>
      ))}
    </fieldset>
  )
}

export function Qr({ url }: { url: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => { void QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((s) => setSrc(`data:image/svg+xml,${encodeURIComponent(s)}`)) }, [url])
  return src ? <img className="qr" src={src} alt="Code to scan with a phone camera to join this map" /> : <span className="qr" />
}

export const fileName = (title: string) => (title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'map').slice(0, 60)

export function download(name: string, body: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
