/** Listening on a phone: record and send to the server, or fall back to the browser's own speech recognition. */

export type VoiceMode = 'record' | 'browser' | 'none'
export const MAX_SECONDS = 30

type Recogniser = {
  lang: string; continuous: boolean; interimResults: boolean
  start(): void; stop(): void; abort(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
const Recognition = () =>
  ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition) as (new () => Recogniser) | undefined

export function voiceMode(serverListens: boolean): VoiceMode {
  // mediaDevices is missing on plain http, whatever the types say.
  if (serverListens && 'mediaDevices' in navigator && 'MediaRecorder' in window) return 'record'
  return Recognition() ? 'browser' : 'none'
}

export interface Listening {
  /** Finish, and get what was heard: sound to send to the server, or text the browser worked out. */
  stop(): Promise<{ wav: Blob } | { text: string }>
  cancel(): void
}

const blocked = 'The microphone is blocked. Allow it for this site in your browser settings, or type instead.'

export async function listen(mode: VoiceMode, on: { level(v: number): void; words(text: string): void; ended(): void }): Promise<Listening> {
  return mode === 'record' ? record(on.level) : recognise(on.words, on.ended)
}

async function record(level: (v: number) => void): Promise<Listening> {
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  } catch (error) {
    throw new Error((error as Error).name === 'NotFoundError' ? 'No microphone found. Type instead.' : blocked)
  }
  const context = new AudioContext()
  void context.resume()
  const meter = context.createAnalyser()
  meter.fftSize = 512
  context.createMediaStreamSource(stream).connect(meter)
  const samples = new Uint8Array(meter.fftSize)
  let frame = 0
  const tick = () => {
    meter.getByteTimeDomainData(samples)
    let peak = 0
    for (const s of samples) peak = Math.max(peak, Math.abs(s - 128))
    level(Math.min(1, peak / 64))
    frame = requestAnimationFrame(tick)
  }
  tick()
  const recorder = new MediaRecorder(stream)
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  recorder.start()
  const release = () => {
    cancelAnimationFrame(frame)
    stream.getTracks().forEach((t) => t.stop())
  }
  return {
    async stop() {
      const ended = new Promise((r) => { recorder.onstop = r })
      if (recorder.state !== 'inactive') { recorder.stop(); await ended }
      release()
      try {
        const sound = await context.decodeAudioData(await new Blob(chunks).arrayBuffer())
        if (sound.duration < 0.3) throw new Error('short')
        return { wav: await toWav(sound) }
      } catch {
        throw new Error('We didn’t catch that. Tap, speak, then tap again.')
      } finally {
        void context.close()
      }
    },
    cancel() {
      if (recorder.state !== 'inactive') recorder.stop()
      release()
      void context.close()
    },
  }
}

/** 16 kHz mono WAV. iPhones and Androids record in different formats; this one always works. */
async function toWav(sound: AudioBuffer): Promise<Blob> {
  const rate = 16_000
  const length = Math.ceil(Math.min(sound.duration, MAX_SECONDS + 2) * rate)
  const offline = new OfflineAudioContext(1, length, rate)
  const source = offline.createBufferSource()
  source.buffer = sound
  source.connect(offline.destination)
  source.start()
  const pcm = (await offline.startRendering()).getChannelData(0)
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  text(36, 'data'); view.setUint32(40, pcm.length * 2, true)
  pcm.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true))
  return new Blob([view.buffer], { type: 'audio/wav' })
}

function recognise(words: (text: string) => void, stoppedItself: () => void): Promise<Listening> {
  const r = new (Recognition()!)()
  r.lang = navigator.language || 'en-GB'
  // Chrome on Android repeats earlier words in continuous mode, so there it stops at the first pause.
  r.continuous = !/Android/i.test(navigator.userAgent)
  r.interimResults = true
  let text = ''
  let problem = ''
  let over: () => void
  const ended = new Promise<void>((res) => { over = res })
  r.onresult = (e) => {
    text = Array.from(e.results, (x) => x[0]!.transcript).join(' ').replace(/\s+/g, ' ').trim()
    words(text)
  }
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') problem = blocked
    else if (e.error !== 'no-speech' && e.error !== 'aborted') problem = 'Speech recognition stopped working. Type instead.'
  }
  let asked = false
  r.onend = () => { over(); if (!asked) stoppedItself() }
  r.start()
  return Promise.resolve({
    async stop() {
      asked = true
      r.stop()
      await Promise.race([ended, new Promise((res) => setTimeout(res, 2500))])
      if (problem) throw new Error(problem)
      if (!text) throw new Error('We didn’t catch that. Tap, speak, then tap again.')
      return { text }
    },
    cancel() { asked = true; r.abort() },
  })
}
