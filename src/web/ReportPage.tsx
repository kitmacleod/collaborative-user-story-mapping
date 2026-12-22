import { useEffect, useRef, useState, type ReactNode } from 'react'
import { REPORT_NOTE_MAX, type ReportNotes } from '../shared/model'
import { REPORT_FIELDS, toReport, type Block, type Span } from '../shared/report'
import { download, fileName, go, toast } from './bits'
import { attempt } from './CardDialog'
import type { Live, View } from './live'

/** The report drafted from the map, kept up to date with it. The host adds the parts only a person can write. */
export function ReportPage({ live, view }: { live: Live; view: View }) {
  const [busy, setBusy] = useState(false)
  const report = toReport({ meta: view.meta, cards: view.cards.values(), releases: view.releases.values() })
  const missing = REPORT_FIELDS.filter((f) => !view.meta.report?.[f.key]?.trim()).length

  const word = async () => {
    setBusy(true)
    try {
      // Loaded only when asked for: the Word writer is nearly as big as the rest of the app.
      const { toWord } = await import('./word')
      download(`${fileName(report.title)}-report.docx`, await toWord(report), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    } catch (e) {
      console.error(e)
      toast('The Word file couldn’t be made. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  return (
    <div className="report-page">
      <header className="bar">
        <button className="quiet" onClick={() => go(`/map/${live.board}`)}>Back to the map</button>
        <h1>Workshop report</h1>
        {view.status !== 'live' && <span className="signal" role="status">Reconnecting. Changes will save when you’re back.</span>}
        <button onClick={() => print()}>Print or save as PDF</button>
        <button className="primary" disabled={busy} onClick={() => void word()}>{busy ? 'Making the file' : 'Download for Word'}</button>
      </header>
      <div className={view.host ? 'report-main' : 'report-main alone'}>
        {view.host && (
          <section className="report-ask" aria-label="Your part of the report">
            <h2>Your part</h2>
            <p>The rest is counted and quoted from the map. {missing ? 'Anything you leave empty is left out of the report.' : ''}</p>
            {REPORT_FIELDS.map((f) => <Answer key={f.key} live={live} field={f} saved={view.meta.report?.[f.key] ?? ''} />)}
            <p className="hint">Everyone on this map can read the report. Before you share it, check that no note names or identifies someone.</p>
          </section>
        )}
        <article className="report">
          <h1>{report.title}</h1>
          <p className="report-sub">{report.subtitle}</p>
          {report.blocks.map((b, i) => <Part key={i} block={b} />)}
        </article>
      </div>
    </div>
  )
}

/** Saves a moment after typing stops, and when leaving the box or the page. */
function Answer({ live, field, saved }: { live: Live; field: { key: keyof ReportNotes; ask: string; hint: string }; saved: string }) {
  const [text, setText] = useState(saved)
  const unsaved = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const save = () => {
    clearTimeout(timer.current)
    if (unsaved.current === null) return
    const words = unsaved.current
    unsaved.current = null
    void attempt(live.do({ op: 'meta.edit', report: { [field.key]: words } }))
  }
  const leave = useRef(save)
  useEffect(() => { leave.current = save })
  useEffect(() => () => leave.current(), [])
  return (
    <label>{field.ask}<small>{field.hint}</small>
      <textarea rows={3} maxLength={REPORT_NOTE_MAX} value={text} onBlur={save} onChange={(e) => {
        setText(e.target.value)
        unsaved.current = e.target.value
        clearTimeout(timer.current)
        timer.current = setTimeout(save, 800)
      }} />
    </label>
  )
}

const inline = (spans: Span[]): ReactNode[] => spans.map((s, i) =>
  typeof s === 'string' ? s : 'bold' in s ? <strong key={i}>{s.bold}</strong> : <a key={i} href={`#note-${s.ref}`}>[{s.ref}]</a>)

function Part({ block: b }: { block: Block }) {
  switch (b.is) {
    case 'heading': {
      const H = b.level === 1 ? 'h2' : 'h3'
      return <H className={b.newPage ? 'new-page' : undefined}>{b.text}</H>
    }
    case 'text': return <p>{inline(b.spans)}</p>
    case 'list': return <ul>{b.items.map((spans, i) => <li key={i}>{inline(spans)}</li>)}</ul>
    case 'table': return (
      <div className="report-table">
        <table>
          <caption>{b.caption}</caption>
          <colgroup>{b.widths.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
          <thead><tr>{b.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{b.rows.map((row, r) => (
            <tr key={r} id={b.numbered ? `note-${row[0]![0] as string}` : undefined}>{row.map((spans, i) => <td key={i}>{inline(spans)}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
    )
  }
}
