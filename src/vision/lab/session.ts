import { startVisionTracker, type VisionTrackerOptions, type VisionLandmarker } from '../tracker'

type LabSession = Omit<VisionTrackerOptions, 'landmarker'> & {
  motionOnly?: () => boolean
  model: VisionLandmarker
  track: MediaStreamTrack
  fallback: () => Promise<VisionLandmarker>
  pause: (reason: string) => void
  resume: (cpu: boolean) => void
  failed: (message: string) => void
}

// Keep one granted stream and one model across temporary interruptions. A new
// callback chain also resets the timestamp source after a camera interruption.
export function monitorSession(options: LabSession) {
  const { track, video, ctx } = options
  let model: VisionLandmarker | undefined = options.model
  let cancel: (() => void) | undefined
  let disposed = false,
    retried = false
  let rebound = false
  let usingCpu = false
  let generation = 0
  let lastFrame = 0
  let playbackTimer: number | undefined
  let check = 0
  const unavailable = () =>
    disposed || document.hidden || track.muted || track.readyState === 'ended'
  function pause(reason: string) {
    clearTimeout(playbackTimer)
    generation++
    cancel?.()
    cancel = undefined
    cancelAnimationFrame(check)
    options.pause(reason)
  }
  function fail(message: string) {
    if (!disposed) options.failed(message)
  }
  async function recover(error?: unknown) {
    if (disposed || !model) return
    if (error) console.warn('Tracking interrupted', error)
    if (retried && error) {
      fail('Tracking stopped. Click Start camera to retry.')
      return
    }
    retried = true
    usingCpu = true
    pause(error ? 'detector error' : 'manual tracking restart')
    const prior = model
    model = undefined
    try {
      prior?.close()
    } catch {
      /* the graphics context may already be lost */
    }
    try {
      const backup = await options.fallback()
      if (disposed) {
        backup.close()
        return
      }
      model = backup
      void resume()
    } catch {
      fail('Hand tracking could not restart. Click Start camera to retry.')
    }
  }
  function watch() {
    if (!cancel || unavailable()) return
    if (performance.now() - lastFrame > 5000) {
      // Direct CPU detection is synchronous. With no frames, renew the video callbacks
      // before throwing away a loaded model and allocating another WASM runtime.
      if (options.yieldAfterDetection && !rebound) {
        rebound = true
        pause('video frame timeout')
        void resume()
        return
      }
      void recover(new Error('No camera frames processed for five seconds'))
      return
    }
    check = requestAnimationFrame(watch)
  }
  async function resume() {
    if (unavailable() || cancel || !model) return
    const id = ++generation
    const selected = model
    try {
      if (video.paused) {
        clearTimeout(playbackTimer)
        playbackTimer = window.setTimeout(() => {
          if (id === generation) fail('Camera playback stalled. Click Start camera to reconnect.')
        }, 5000)
        await video.play()
        if (id === generation) clearTimeout(playbackTimer)
      }
      if (disposed || id !== generation || unavailable()) return
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
      options.resume(usingCpu)
      lastFrame = performance.now()
      const started = lastFrame
      cancel = startVisionTracker({
        ...options,
        // This session owns the model. Pausing only cancels frame callbacks.
        landmarker: {
          close() {},
          detectForVideo: (v, t) =>
            options.motionOnly?.()
              ? { landmarks: [], worldLandmarks: [], handedness: [], handednesses: [] }
              : selected.detectForVideo(v, t),
        },
        onDetectionError: (error) => {
          if (id === generation) void recover(error)
        },
        emitHandFrame(frame, tracks) {
          if (id !== generation || unavailable()) return
          rebound = false
          // Allow a fresh automatic recovery after a sustained healthy interval.
          if (performance.now() - started > 10000) retried = false
          lastFrame = performance.now()
          options.emitHandFrame(frame, tracks)
        },
      })
      check = requestAnimationFrame(watch)
    } catch {
      if (id === generation) fail('Camera playback paused. Click Start camera to retry.')
    }
  }
  function visibility() {
    if (disposed) return
    track.enabled = !document.hidden
    if (document.hidden) pause('page hidden')
    else void resume()
  }
  const muted = () => pause('camera muted')
  const unmuted = () => void resume()
  const playbackPaused = () => {
    if (unavailable() || !cancel) return
    pause('camera paused')
    void resume()
  }
  document.addEventListener('visibilitychange', visibility)
  track.addEventListener('mute', muted)
  track.addEventListener('unmute', unmuted)
  video.addEventListener('pause', playbackPaused)
  if (document.hidden) visibility()
  else if (track.muted) muted()
  else void resume()
  function stop() {
    if (disposed) return
    disposed = true
    clearTimeout(playbackTimer)
    generation++
    document.removeEventListener('visibilitychange', visibility)
    track.removeEventListener('mute', muted)
    track.removeEventListener('unmute', unmuted)
    video.removeEventListener('pause', playbackPaused)
    cancelAnimationFrame(check)
    cancel?.()
    try {
      model?.close()
    } catch (error) {
      console.warn('Hand model cleanup failed', error)
    }
  }
  return {
    stop,
    restart: () => {
      if (!unavailable()) void recover()
    },
  }
}
