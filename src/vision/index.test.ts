// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { startVision } from './index'
import { createVisionEngine } from './engine'
import { bus } from '../contracts/bus'

vi.mock('./landmarker', () => ({ createHandLandmarker: async () => ({ close: vi.fn() }) }))
vi.mock('./tracker', () => ({ startVisionTracker: () => vi.fn() }))
vi.mock('./engine', () => ({
  createVisionEngine: vi.fn(() => ({ reset: vi.fn(), stop: vi.fn(), push: vi.fn() })),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  history.replaceState({}, '', '/')
})

it.each([
  [true, '', true, false],
  [true, '?predict=0', false, false],
  [true, '?polykeys=1', false, true],
  [false, '?polykeys=1', true, false],
] as const)('isolates keys opt-in, DEV=%s %s', async (dev, query, prediction, keys) => {
  vi.stubEnv('DEV', dev)
  const track = new EventTarget()
  class Stream {
    getVideoTracks() {
      return [track]
    }
  }
  vi.stubGlobal('MediaStream', Stream)
  history.replaceState({}, '', '/' + query)
  const video = Object.assign(document.createElement('video'), {
    srcObject: new Stream(),
    requestVideoFrameCallback: vi.fn(),
    cancelVideoFrameCallback: vi.fn(),
  })
  const emit = vi.spyOn(bus, 'emit')
  const stop = startVision(video, {} as AudioContext)
  await Promise.resolve()
  const [options] = vi.mocked(createVisionEngine).mock.calls[0]
  expect(options.predict).toBe(prediction)
  expect(options.experimentalKeys).toEqual(keys ? {} : undefined)
  expect(emit.mock.calls.some(([name]) => name === 'instrument:select')).toBe(false)
  const engine = vi.mocked(createVisionEngine).mock.results[0].value
  track.dispatchEvent(new Event('mute'))
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  expect(engine.reset).toHaveBeenCalledTimes(2)
  stop()
  track.dispatchEvent(new Event('mute'))
  document.dispatchEvent(new Event('visibilitychange'))
  expect(engine.reset).toHaveBeenCalledTimes(2)
})
