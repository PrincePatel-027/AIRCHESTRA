// Test-only fake Web Audio context: records which nodes were built on it. No real audio.
import { vi } from 'vitest'

export interface FakeParam {
  value: number
  setTargetAtTime: ReturnType<typeof vi.fn>
  setValueAtTime: ReturnType<typeof vi.fn>
  linearRampToValueAtTime: ReturnType<typeof vi.fn>
  cancelScheduledValues: ReturnType<typeof vi.fn>
}

export interface FakeNode {
  kind: 'gain' | 'compressor' | 'source' | 'filter' | 'shaper'
  owner: FakeContext
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  gain: FakeParam
  threshold: FakeParam
  knee: FakeParam
  ratio: FakeParam
  attack: FakeParam
  release: FakeParam
  // WaveShaperNode
  curve: Float32Array | null
  oversample: string
  // BiquadFilterNode
  type: string
  frequency: FakeParam
  Q: FakeParam
  // AudioBufferSourceNode
  buffer: unknown
  detune: FakeParam
  playbackRate: FakeParam
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  onended: (() => void) | null
}

const param = (value = 0): FakeParam => ({
  value,
  setTargetAtTime: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  cancelScheduledValues: vi.fn(),
})

/** Stands in for a decoded AudioBuffer; `name` says which file it came from. */
export interface FakeBuffer {
  name: string
  decodedBy: FakeContext
}

export class FakeContext {
  currentTime = 0
  readonly destination = { kind: 'destination' }
  readonly nodes: FakeNode[] = []
  readonly decodeAudioData = vi.fn(async (data: ArrayBuffer): Promise<FakeBuffer> => ({
    name: new TextDecoder().decode(data),
    decodedBy: this,
  }))

  private node(kind: FakeNode['kind']): FakeNode {
    const n: FakeNode = {
      kind,
      owner: this,
      connect: vi.fn(),
      disconnect: vi.fn(),
      gain: param(1),
      // Web Audio DynamicsCompressorNode defaults, so a parameter the rack never sets is caught.
      threshold: param(-24),
      knee: param(30),
      ratio: param(12),
      attack: param(0.003),
      release: param(0.25),
      curve: null,
      oversample: 'none',
      type: 'lowpass',
      frequency: param(350),
      Q: param(1),
      buffer: null,
      detune: param(0),
      playbackRate: param(1),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    }
    this.nodes.push(n)
    return n
  }

  createGain() {
    return this.node('gain')
  }

  createDynamicsCompressor() {
    return this.node('compressor')
  }

  createBufferSource() {
    return this.node('source')
  }

  createBiquadFilter() {
    return this.node('filter')
  }

  createWaveShaper() {
    return this.node('shaper')
  }

  /** Nodes of one kind, in build order. */
  of(kind: FakeNode['kind']): FakeNode[] {
    return this.nodes.filter((n) => n.kind === kind)
  }

  /** The fake typed as the browser context the code under test expects. */
  asAudio(): AudioContext {
    return this as unknown as AudioContext
  }
}

/** Stands in for the browser's OfflineAudioContext, which Node does not have. */
export class FakeOfflineContext extends FakeContext {}

/** A fetch fake: the body of every response is the URL, so the fake decode names the buffer after it.
 *  URLs in `failing` answer 404 until removed; URLs in `html` answer 200 text/html (Vite's dev-server fallback
 *  for a missing file). */
export function fakeFetch(failing = new Set<string>(), html = new Set<string>()) {
  const fn = vi.fn(async (url: string) => {
    if (failing.has(url))
      return {
        ok: false,
        status: 404,
        headers: new Headers({ 'content-type': 'text/html' }),
        arrayBuffer: async () => new ArrayBuffer(0),
      }
    if (html.has(url))
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/html' }),
        arrayBuffer: async () => new TextEncoder().encode('<!doctype html>').buffer,
      }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'audio/wav' }),
      arrayBuffer: async () => new TextEncoder().encode(url).buffer,
    }
  })
  return { fn, failing, html }
}
