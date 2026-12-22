import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { byPos, type Card } from '../shared/model'
import { attempt } from './CardDialog'
import type { Live, View } from './live'

export interface Drop { parent: string | null; release: string | null; pos: number; /** The card it lands next to, and on which side. */ near: string | null; after: boolean; zone: string; /** Set on the themes board, where only the theme changes. */ theme?: string | null }
export interface Dragging { card: Card; x: number; y: number; dx: number; dy: number; width: number; drop: Drop | null }

/** `data-zone` on an element says what lands there: "note|step|release", "note|theme|id" on the themes board, "step|activity" or "activity". */
function findDrop(card: Card, x: number, y: number, view: View): Drop | null {
  const zoneEl = document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>('[data-zone]')).find((el) => el?.dataset.zone!.split('|')[0] === card.kind)
  if (!zoneEl) return null
  const zone = zoneEl.dataset.zone!
  if (zone.startsWith('note|theme|')) return { theme: zone.split('|')[2] || null, parent: card.parent, release: card.release, pos: card.pos, near: null, after: false, zone }
  const [, parent = '', release = ''] = zone.split('|')
  const place = { parent: parent || null, release: release || null, zone }
  const { map } = view
  let row: Card[]
  let near: Card | undefined
  let after = true
  if (card.kind === 'note') {
    row = (parent ? map.cell(parent, release || null) : map.tray).filter((c) => c.id !== card.id)
    for (const el of zoneEl.querySelectorAll<HTMLElement>('[data-card]')) {
      const r = el.getBoundingClientRect()
      const c = row.find((n) => n.id === el.dataset.card)
      if (!c) continue
      if (y < r.top + r.height / 2) { near = c; after = false; break }
      near = c
    }
  } else {
    row = (card.kind === 'activity' ? map.groups.flatMap((g) => g.activity ?? []) : map.steps.filter((s) => (parent ? s.parent === parent : !map.groups.some((g) => g.activity?.id === s.parent)))).filter((c) => c.id !== card.id)
    const over = zoneEl.dataset.near
    if (over === card.id) return null
    near = row.find((c) => c.id === over)
    const r = zoneEl.getBoundingClientRect()
    after = x > r.left + r.width / 2
  }
  row.sort(byPos)
  if (!near) { near = row.at(-1); after = true }
  if (!near) return { ...place, pos: 1, near: null, after }
  const at = row.indexOf(near)
  const other = row[after ? at + 1 : at - 1]
  return { ...place, near: near.id, after, pos: other ? (near.pos + other.pos) / 2 : near.pos + (after ? 1 : -1) }
}

/** Drag cards with a mouse or pen. Touch scrolls instead, and moves cards from the card's own dialog. */
export function useDrag(live: Live, view: View) {
  const [dragging, setDragging] = useState<Dragging | null>(null)
  const start = useRef<{ card: Card; x: number; y: number; dx: number; dy: number; width: number } | null>(null)
  const now = useRef<Dragging | null>(null)
  const latest = useRef(view)
  latest.current = view
  const justDragged = useRef(false)

  useEffect(() => {
    const set = (d: Dragging | null) => { now.current = d; setDragging(d) }
    const move = (e: PointerEvent) => {
      const s = start.current
      if (!s) return
      if (!now.current && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return
      e.preventDefault()
      set({ ...s, x: e.clientX, y: e.clientY, drop: findDrop(s.card, e.clientX, e.clientY, latest.current) })
    }
    const end = (e: PointerEvent) => {
      const d = now.current
      start.current = null
      if (!d) return
      set(null)
      justDragged.current = true
      setTimeout(() => { justDragged.current = false })
      if (e.type === 'pointerup' && d.drop) {
        const { parent, release, pos, theme } = d.drop
        if (theme === undefined) void attempt(live.do({ op: 'card.move', id: d.card.id, parent, release, pos }))
        else if (theme !== (d.card.theme ?? null)) void attempt(live.do({ op: 'card.sort', id: d.card.id, theme }))
      }
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && now.current) { start.current = null; set(null) } }
    addEventListener('pointermove', move)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
      removeEventListener('keydown', key)
    }
  }, [live])

  const grab = useCallback((card: Card) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || e.pointerType === 'touch') return
    const r = e.currentTarget.getBoundingClientRect()
    start.current = { card, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, width: r.width }
  }, [])
  /** True for the click that ends a drag, which shouldn't also open the card. */
  const dragged = useCallback(() => justDragged.current, [])
  return { dragging, grab, dragged }
}
