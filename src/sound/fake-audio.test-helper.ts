// Test-only fake Web Audio context: records which nodes were built on it. No real audio.
import { vi } from 'vitest'

export interface FakeParam {
  value: number
  setTargetAtTime: ReturnType<typeof vi.fn>
}

export interface FakeNode {
  kind: 'gain' | 'compressor'
  owner: FakeContext
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  gain: FakeParam
  threshold: FakeParam
  knee: FakeParam
  ratio: FakeParam
  attack: FakeParam
  release: FakeParam
}

const param = (value = 0): FakeParam => ({ value, setTargetAtTime: vi.fn() })

export class FakeContext {
  currentTime = 0
  readonly destination = { kind: 'destination' }
  readonly nodes: FakeNode[] = []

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

  /** The fake typed as the browser context the code under test expects. */
  asAudio(): AudioContext {
    return this as unknown as AudioContext
  }
}

/** Stands in for the browser's OfflineAudioContext, which Node does not have. */
export class FakeOfflineContext extends FakeContext {}
