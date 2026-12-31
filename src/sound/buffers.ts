// Decoded sample cache shared by every rack, live and offline (TASKS L2.6, TECH_SPEC 9.2 buffers.ts).
import type { InstrumentId } from '../contracts/types'

/** Where a sample file is served from: public/samples/<instrument>/<file> (INSTRUMENTS.md section 6). */
export const sampleUrl = (instrument: InstrumentId, file: string): string =>
  `${import.meta.env.BASE_URL}samples/${instrument}/${file}`

// One module-level cache url -> decoded buffer. A rejected promise is deleted, so the next load fetches again.
const cache = new Map<string, Promise<AudioBuffer>>()
// The live context startSound captured; null when no live rack exists (an offline-only test or render).
let decodeCtx: BaseAudioContext | null = null

/** startSound sets the live context; dispose sets it back to null. */
export function setDecodeContext(ctx: BaseAudioContext | null): void {
  decodeCtx = ctx
}

// audio/* is what Vite and most hosts send for .wav; some static hosts send octet-stream or no type at all.
const isAudioType = (type: string): boolean =>
  type === '' || /^(audio\/|application\/octet-stream)/i.test(type.trim())

export function loadBuffer(url: string, rackCtx: BaseAudioContext): Promise<AudioBuffer> {
  const existing = cache.get(url)
  if (existing) return existing
  const ctx = decodeCtx ?? rackCtx
  const pending = (async () => {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`sound: sample not found: ${url} (HTTP ${res.status})`)
    // Vite's dev server (and an SPA host) answers a missing file with 200 and index.html, which would
    // otherwise surface as "EncodingError: Unable to decode audio data".
    const type = res.headers.get('content-type') ?? ''
    if (!isAudioType(type))
      throw new Error(`sound: sample not found: ${url} (answered ${type}, not audio)`)
    return ctx.decodeAudioData(await res.arrayBuffer())
  })()
  cache.set(url, pending)
  pending.catch(() => {
    // Only evict this promise: a newer load of the same URL may already be in the cache.
    if (cache.get(url) === pending) cache.delete(url)
  })
  return pending
}

/** Test-only: forget every buffer and the captured context. */
export function resetBufferCache(): void {
  cache.clear()
  decodeCtx = null
}
