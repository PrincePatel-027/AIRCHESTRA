import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPool, type Reply } from './live'
import { createHandLandmarker } from './landmarker'

vi.mock('./landmarker', () => ({ createHandLandmarker: vi.fn() }))

class MockWorker {
  terminate = vi.fn()
  postMessage = vi.fn()
  onmessage?: (event: { data: Reply }) => void
  reply(data: Reply) {
    this.onmessage?.({ data })
  }
  ready(ready: 'CPU' | 'GPU' = 'CPU') {
    this.reply({ ready })
  }
  finish(ms = 50) {
    this.reply({ landmarks: [], handedness: [], ms })
  }
}

function setup() {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const workers: MockWorker[] = []
  const snapshots: { close: () => void }[] = []
  vi.stubGlobal(
    'VideoFrame',
    class {
      close = vi.fn()
      constructor() {
        snapshots.push(this)
      }
    },
  )
  const pool = createPool({
    cpu: false,
    parallel: true,
    hands: 2,
    onFailure: vi.fn(),
    spawn: () => {
      const worker = new MockWorker()
      workers.push(worker)
      return worker as unknown as Worker
    },
  })
  const delivered: number[] = []
  const send = (t: number) => pool.submit({} as HTMLVideoElement, t, () => delivered.push(t))
  const first = workers[0]
  function backlog(backend: 'CPU' | 'GPU') {
    first.ready(backend)
    send(0)
    for (let i = 1; i <= 15; i++) {
      send(i)
      first.finish()
    }
  }
  return { first, workers, pool, send, snapshots, delivered, backlog }
}
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('live camera workers', () => {
  it('transfers only the latest waiting frame and closes every superseded snapshot', () => {
    const { first, pool, send, snapshots, delivered } = setup()
    send(0)
    expect(snapshots).toHaveLength(0)
    first.ready()
    send(1)
    send(2)
    send(3)
    expect(first.postMessage).toHaveBeenCalledTimes(2)
    expect(snapshots[1].close).toHaveBeenCalledOnce()
    first.finish()
    expect(first.postMessage).toHaveBeenLastCalledWith({ frame: snapshots[2], timestamp: 3 }, [
      snapshots[2],
    ])
    first.finish()
    expect(delivered).toEqual([1, 3])
    send(4)
    send(5)
    pool.close()
    pool.close()
    first.finish()
    expect(snapshots[4].close).toHaveBeenCalledOnce()
    expect(first.terminate).toHaveBeenCalledOnce()
    expect(delivered).toEqual([1, 3])
    expect(vi.getTimerCount()).toBe(0)
  })
  it('discards captures from before a mute and does not replay a stalled strike', () => {
    const { first, pool, send, delivered, snapshots } = setup()
    first.ready()
    send(1)
    send(2)
    pool.discard()
    expect(snapshots[1].close).toHaveBeenCalledOnce()
    first.finish()
    send(3)
    vi.advanceTimersByTime(300)
    first.finish()
    send(4)
    first.finish()
    expect(delivered).toEqual([4])
    pool.close()
  })
  it('does not add work on a slow camera without a backlog', () => {
    const { first, workers, pool, send } = setup()
    first.ready()
    for (let i = 0; i < 50; i++) {
      send(i)
      first.finish()
    }
    expect(workers).toHaveLength(1)
    pool.close()
  })
  it('drops out-of-order completions and backs off if the extra worker does not improve throughput', () => {
    const { first, workers, pool, send, delivered, backlog } = setup()
    backlog('CPU')
    const second = workers[1]
    second.ready()
    expect(pool.label).toBe('CPU ×2')
    send(16)
    second.finish()
    first.finish()
    expect(delivered).not.toContain(15)
    expect(delivered.at(-1)).toBe(16)
    vi.advanceTimersByTime(10200)
    send(17)
    first.finish()
    expect(pool.label).toBe('CPU')
    expect(workers).toHaveLength(2)
    pool.close()
  })
  it('keeps both workers when they sustain 30 ordered results/s over a 20/s baseline', () => {
    const { first, workers, pool, send, backlog } = setup()
    backlog('CPU')
    workers[1].ready()
    first.finish()
    vi.advanceTimersByTime(4000)
    for (let i = 0; i < 92; i++) {
      send(16 + i * 2)
      send(17 + i * 2)
      vi.advanceTimersByTime(33)
      first.finish()
      vi.advanceTimersByTime(33)
      workers[1].finish()
    }
    expect(pool.label).toBe('CPU ×2')
    pool.close()
  })
  it('switches a persistently overloaded GPU to CPU once, without waiting on a stale frame', () => {
    const { first, workers, pool, backlog, snapshots } = setup()
    backlog('GPU')
    expect(first.terminate).toHaveBeenCalledOnce()
    expect(snapshots.at(-1)?.close).toHaveBeenCalledOnce()
    expect(workers[1].postMessage).toHaveBeenCalledWith({ backend: 'CPU', hands: 2 })
    pool.close()
  })
  it('recovers a hung worker and closes a late compatibility model after stop', async () => {
    const { first, workers, pool, send } = setup()
    first.ready('GPU')
    send(1)
    vi.advanceTimersByTime(3000)
    expect(first.terminate).toHaveBeenCalledOnce()
    const close = vi.fn()
    vi.mocked(createHandLandmarker).mockResolvedValueOnce({ close } as unknown as Awaited<
      ReturnType<typeof createHandLandmarker>
    >)
    workers[1].reply({ error: 'WebGL unavailable' })
    expect(createHandLandmarker).toHaveBeenCalledWith(true, 2)
    pool.close()
    await Promise.resolve()
    expect(close).toHaveBeenCalledOnce()
  })
})
