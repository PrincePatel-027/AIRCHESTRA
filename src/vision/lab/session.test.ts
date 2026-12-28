// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { monitorSession } from './session'
import { startVisionTracker, type VisionTrackerOptions } from '../tracker'

vi.mock('../tracker', () => ({ startVisionTracker: vi.fn(() => vi.fn()) }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function setup(yieldAfterDetection = false) {
  let next: FrameRequestCallback | undefined
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    next = cb
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    next = undefined
  })
  const track = Object.assign(new EventTarget(), {
    muted: false,
    enabled: true,
    readyState: 'live',
  })
  const video = document.createElement('video')
  vi.spyOn(video, 'paused', 'get').mockReturnValue(false)
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const hide = (state: boolean) => {
    hidden.mockReturnValue(state)
    document.dispatchEvent(new Event('visibilitychange'))
  }
  const model = { detectForVideo: vi.fn(), close: vi.fn() },
    backup = { detectForVideo: vi.fn(), close: vi.fn() }
  const fallback = vi.fn(async () => backup)
  const pause = vi.fn(),
    resume = vi.fn(),
    failed = vi.fn(),
    emitHandFrame = vi.fn()
  const { stop, restart } = monitorSession({
    yieldAfterDetection,
    video,
    track: track as unknown as MediaStreamTrack,
    ctx: {} as AudioContext,
    model,
    fallback,
    pause,
    resume,
    failed,
    emitHandFrame,
    emitVisionStats: vi.fn(),
  })
  const latest = (): VisionTrackerOptions => vi.mocked(startVisionTracker).mock.calls.at(-1)![0]
  return {
    video,
    track,
    hide,
    model,
    backup,
    fallback,
    pause,
    resume,
    failed,
    stop,
    restart,
    latest,
    emitHandFrame,
    tick: () => next?.(performance.now()),
  }
}

it('pauses the granted camera, resumes once and ignores old frames', () => {
  const t = setup()
  const first = t.latest()
  t.hide(true)
  expect(t.track.enabled).toBe(false)
  expect(t.pause).toHaveBeenCalledWith('page hidden')
  expect(t.model.close).not.toHaveBeenCalled()
  t.hide(false)
  t.hide(false)
  expect(t.track.enabled).toBe(true)
  expect(startVisionTracker).toHaveBeenCalledTimes(2)
  const frame = { hands: [], time: 1, timeSource: 'captureTime' as const }
  first.emitHandFrame(frame, [])
  t.latest().emitHandFrame(frame, [])
  expect(t.emitHandFrame).toHaveBeenCalledTimes(1)
  t.stop()
  t.hide(false)
  expect(t.model.close).toHaveBeenCalledTimes(1)
  expect(startVisionTracker).toHaveBeenCalledTimes(2)
})
it('waits for both visibility and unmute and recovers a paused video', () => {
  const t = setup()
  t.track.muted = true
  t.track.dispatchEvent(new Event('mute'))
  expect(t.pause).toHaveBeenCalledWith('camera muted')
  t.hide(true)
  t.hide(false)
  expect(t.resume).toHaveBeenCalledTimes(1)
  t.track.muted = false
  t.track.dispatchEvent(new Event('unmute'))
  expect(t.resume).toHaveBeenCalledTimes(2)
  t.video.dispatchEvent(new Event('pause'))
  expect(t.resume).toHaveBeenCalledTimes(3)
  t.stop()
  t.track.dispatchEvent(new Event('unmute'))
  expect(t.resume).toHaveBeenCalledTimes(3)
})
it('switches to CPU once on a detector failure and surfaces repeat failures', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const t = setup()
  t.latest().onDetectionError?.(new Error('GPU lost'))
  await Promise.resolve()
  expect(t.model.close).toHaveBeenCalledTimes(1)
  expect(t.resume).toHaveBeenCalledTimes(2)
  t.latest().onDetectionError?.(new Error('CPU lost'))
  expect(t.fallback).toHaveBeenCalledTimes(1)
  expect(t.failed).toHaveBeenCalledTimes(1)
  t.stop()
})
it('disposes a late fallback on stop instead of restarting the camera', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const t = setup()
  vi.spyOn(performance, 'now').mockReturnValue(1e9)
  t.tick()
  t.stop()
  await Promise.resolve()
  expect(t.backup.close).toHaveBeenCalledTimes(1)
  expect(t.resume).toHaveBeenCalledTimes(1)
})
it('serializes manual restarts and preserves a running camera stream', async () => {
  const t = setup()
  t.restart()
  t.restart()
  await Promise.resolve()
  expect(t.fallback).toHaveBeenCalledTimes(1)
  expect(t.track.enabled).toBe(true)
  expect(t.resume).toHaveBeenLastCalledWith(true)
  t.stop()
})

it('permits another recovery after ten seconds of healthy tracking', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  const t = setup()
  t.restart()
  await Promise.resolve()
  for (let i = 1; i <= 11; i++) {
    clock.mockReturnValue(i * 1000)
    t.latest().emitHandFrame({ time: i, hands: [], timeSource: 'captureTime' }, [])
    t.tick()
  }
  t.latest().onDetectionError?.(new Error('later failure'))
  await Promise.resolve()
  expect(t.failed).not.toHaveBeenCalled()
  expect(t.fallback).toHaveBeenCalledTimes(2)
  t.stop()
})
it('offers a fresh start when video playback hangs', () => {
  vi.useFakeTimers()
  try {
    const t = setup()
    vi.spyOn(t.video, 'paused', 'get').mockReturnValue(true)
    vi.spyOn(t.video, 'play').mockImplementation(() => new Promise(() => {}))
    t.video.dispatchEvent(new Event('pause'))
    vi.advanceTimersByTime(5100)
    expect(t.failed).toHaveBeenCalledWith(expect.stringContaining('Start camera'))
    t.stop()
  } finally {
    vi.useRealTimers()
  }
})

it('renews the compatibility video callbacks first and replaces the detector only on repeated stalls', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  const t = setup(true)
  const first = t.latest()
  clock.mockReturnValue(5100)
  t.tick()
  expect(t.pause).toHaveBeenCalledWith('video frame timeout')
  expect(t.fallback).not.toHaveBeenCalled()
  expect(t.model.close).not.toHaveBeenCalled()
  const frame = { hands: [], time: 5.2, timeSource: 'presentationTime' as const }
  first.emitHandFrame(frame, [])
  expect(t.emitHandFrame).not.toHaveBeenCalled()
  t.latest().emitHandFrame(frame, [])
  expect(t.emitHandFrame).toHaveBeenCalledTimes(1)
  clock.mockReturnValue(10300)
  t.tick()
  expect(t.fallback).not.toHaveBeenCalled()
  clock.mockReturnValue(15500)
  t.tick()
  await Promise.resolve()
  expect(t.fallback).toHaveBeenCalledTimes(1)
  expect(t.model.close).toHaveBeenCalledTimes(1)
  t.stop()
})
