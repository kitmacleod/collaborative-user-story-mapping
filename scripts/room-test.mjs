/**
 * Fills a room: 30 people join one map, all add stickies and vote at the same moment,
 * a third lose signal and come back, and then every screen must show the same map.
 *
 *   npm run dev          (in one terminal)
 *   npm run test:room    (in another; add a number for a different size)
 */
const BASE = process.env.BASE ?? 'http://localhost:8787'
const PEOPLE = Number(process.argv[2] ?? 30)
const EACH = 8
const run = Date.now().toString(36)
const uid = () => crypto.randomUUID()

async function call(path, { cookie = '', body, method } = {}) {
  const res = await fetch(BASE + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: { origin: BASE, cookie, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
  return { data: await res.json(), cookie: res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') }
}

async function signIn(n) {
  const email = `room-${run}-${n}@example.com`
  await call('/api/auth/email-otp/send-verification-otp', { body: { email, type: 'sign-in' } })
  return (await call('/api/auth/sign-in/email-otp', { body: { email, otp: '123456', name: `Person ${n}` } })).cookie
}

class Phone {
  cards = new Map(); waiting = new Map(); seen = new Map(); refused = []
  constructor(cookie, board) { this.cookie = cookie; this.board = board }
  connect() {
    return new Promise((ready, fail) => {
      this.ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/boards/${this.board}/live?screen=phone`, { headers: { cookie: this.cookie, origin: BASE } })
      this.ws.onerror = () => fail(new Error('could not connect'))
      this.ws.onmessage = ({ data }) => {
        const m = JSON.parse(data)
        if (m.t === 'snapshot') {
          this.cards = new Map(m.cards.map((c) => [c.id, c]))
          for (const [ref, { op }] of this.waiting) this.ws.send(JSON.stringify({ ref, op }))
          ready()
        }
        if (m.t === 'change' && m.change.set === 'card') { this.cards.set(m.change.card.id, m.change.card); this.seen.set(m.change.card.id, performance.now()) }
        if (m.t === 'refused') this.refused.push(m.why)
        if (m.ref && this.waiting.has(m.ref)) { this.waiting.get(m.ref).done(); this.waiting.delete(m.ref) }
      }
    })
  }
  do(op) {
    return new Promise((done) => {
      const ref = uid()
      this.waiting.set(ref, { op, done })
      if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ ref, op }))
    })
  }
}

const started = performance.now()
const cookies = await Promise.all(Array.from({ length: PEOPLE }, (_, i) => signIn(i)))
const { data: { id: board } } = await call('/api/boards', { cookie: cookies[0], body: { title: `Room test ${run}` } })
const { data: { joinCode } } = await call(`/api/boards/${board}`, { cookie: cookies[0] })
await Promise.all(cookies.slice(1).map((cookie) => call(`/api/join/${joinCode}`, { cookie, body: {} })))
const phones = cookies.map((c) => new Phone(c, board))
await Promise.all(phones.map((p) => p.connect()))
console.log(`${PEOPLE} people signed in and joined in ${((performance.now() - started) / 1000).toFixed(1)}s`)

const step = uid()
await phones[0].do({ op: 'card.add', id: step, kind: 'step', text: 'Pick a time' })
const sentAt = new Map()
await Promise.all(phones.map(async (p, n) => {
  const jobs = []
  for (let i = 0; i < EACH; i++) {
    const id = uid()
    sentAt.set(id, performance.now())
    jobs.push(p.do({ op: 'card.add', id, kind: 'note', text: `Person ${n} makes point ${i}`, parent: step }))
    if (i === 3 && n % 3 === 1) {
      p.ws.close()
      setTimeout(() => p.connect(), 200 + Math.random() * 500)
    }
    await new Promise((r) => setTimeout(r, Math.random() * 60))
  }
  jobs.push(p.do({ op: 'card.vote', id: step, on: true }))
  await Promise.all(jobs)
}))
await new Promise((r) => setTimeout(r, 500))

const picture = (p) => JSON.stringify([...p.cards.values()].map((c) => [c.id, c.text, c.pos, [...c.votes].sort()]).sort())
const expected = PEOPLE * EACH + 1
const same = phones.every((p) => picture(p) === picture(phones[0]))
const late = [...sentAt].flatMap(([id, t]) => phones.filter((_, n) => n % 3 !== 1).map((p) => p.seen.get(id)).filter(Boolean).map((s) => s - t)).sort((a, b) => a - b)
const at = (q) => Math.round(late[Math.floor((late.length - 1) * q)])
const failures = [
  phones[0].cards.size !== expected && `expected ${expected} stickies, found ${phones[0].cards.size}`,
  !same && 'screens disagree',
  phones[0].cards.get(step).votes.length !== PEOPLE && 'votes were lost',
  phones.some((p) => p.refused.length) && `refused: ${phones.flatMap((p) => p.refused)[0]}`,
].filter(Boolean)
console.log(`${phones[0].cards.size} stickies and votes on ${PEOPLE} screens. Phone to every screen: half within ${at(0.5)} ms, 99% within ${at(0.99)} ms`)
await call(`/api/boards/${board}`, { cookie: cookies[0], method: 'DELETE' })
console.log(failures.length ? `FAILED: ${failures.join('; ')}` : 'PASSED: nothing lost, nothing doubled, every screen the same')
process.exit(failures.length ? 1 : 0)
