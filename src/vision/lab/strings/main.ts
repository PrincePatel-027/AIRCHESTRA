import { KEY_FRAME_GAP_MS } from '../../gestures/keys'
import type { TrackedHand } from '../../hands'
import { cpuDetector, directDetector } from '../detector'
import { monitorSession } from '../session'
import { cpuLoader, openCamera } from '../startup'
import { strings, LIMIT, type Player, type Point, type Strike } from './strings'
import { stage } from './stage'
import { loopPedal } from './loop'
import { instrument } from './sound'

const get = (id: string) => document.getElementById(id)!
const video = document.querySelector('video')!
const surface = get('surface'),
  camera = get('camera'),
  privacy = get('privacy')
const canvas = document.querySelector('canvas')!
const view = stage(canvas),
  audio = instrument()
const touch = matchMedia('(pointer:coarse)').matches
if (touch) get('pointer').querySelector('span')!.textContent = 'Use touch'
let mode: 'intro' | 'starting' | 'camera' | 'pointer' = 'intro'
let tracks: TrackedHand[] = [],
  players: Player[] = []
let sequence = 0,
  session: ReturnType<typeof monitorSession> | undefined
let stream: MediaStream | undefined
let dirty = true
let batch = 0,
  noticeUntil = 0,
  lastSeen = 0
let dragging: number | undefined,
  origin: Point | undefined,
  playing = false
let timeout: number | undefined
const now = () => performance.now() / 1000
const pedal = loopPedal(audio, (s) => {
  if (!audio.muted) view.echo(s, now())
})
function hit(s: Strike) {
  const delay = 0.008 * batch++
  view.splash(s, now() + delay)
  pedal.mark(s, audio.pluck(s, delay))
  noticeUntil = 0
}
const scene = strings(hit, audio.retune)
const cover = strings(() => {})
const write = (el: HTMLElement, s: string) => {
  if (el.textContent !== s) el.textContent = s
}
function size() {
  const aspect = video.videoWidth / video.videoHeight
  const width =
    mode === 'camera' && aspect ? Math.min(innerWidth, innerHeight * aspect) : innerWidth
  const height = mode === 'camera' && aspect ? width / aspect : innerHeight
  surface.style.width = width + 'px'
  surface.style.height = height + 'px'
  dirty = true
  view.resize()
  scene.setAspect(width / height)
  cover.clear()
  cover.setAspect(width / height)
  const x = width < 640 ? 0.06 : 0.165
  cover.seed({ x, y: 0.566 }, { x: 1 - x - 0.075, y: 0.385 })
  cover.seed({ x: x + 0.064, y: 0.432 }, { x: 1 - x, y: 0.653 })
  cover.seed({ x: x + 0.115, y: 0.704 }, { x: 1 - x - 0.023, y: 0.488 })
}
window.addEventListener('resize', size)
video.addEventListener('resize', size)
size()
function notify(msg: string, duration = 3) {
  write(get('hint'), msg)
  noticeUntil = now() + duration
}
function controls() {
  const live = mode === 'camera' || mode === 'pointer'
  document.body.classList.toggle('live', live)
  document.body.classList.toggle('pointer', mode === 'pointer')
  if (live) pedal.open()
  document.querySelector('main')!.hidden = live
  video.hidden = mode !== 'camera'
  get('exit').hidden = get('foot').hidden = !live
  get('undo').hidden = !live || !scene.wires.length
  write(camera.querySelector('span')!, mode === 'starting' ? 'Cancel' : 'Start camera')
  size()
}
function info(t: number) {
  const n = scene.wires.length
  const mouse = mode === 'pointer'
  const visible = t - lastSeen < 0.35 ? players.length : 0
  write(
    get('indicator'),
    mouse ? (touch ? 'Touch' : 'Mouse') : visible + (visible === 1 ? ' hand' : ' hands'),
  )
  write(get('count'), n + (n === 1 ? ' string' : ' strings'))
  const undo = get('undo')
  if (undo.hidden !== !n) undo.hidden = !n
  const hint = get('hint')
  if (t < noticeUntil) {
    hint.hidden = false
    return
  }
  let msg = ''
  if (scene.draft) msg = scene.valid ? 'Release to place the string' : 'Pull farther apart'
  else if (scene.editing)
    msg = mouse ? 'Drag to tune. Release to place.' : 'Move to tune. Flick with your free hand.'
  else if (n === LIMIT) msg = 'Eight strings placed. Undo one to draw another.'
  else if (mouse && !n) msg = 'Drag anywhere to draw a string.'
  else if (!mouse && !n)
    msg =
      visible < 2
        ? 'Show both hands in the camera.'
        : 'Pinch thumb and index on both hands, then pull apart.'
  else if (!mouse && !visible) msg = 'Bring a hand back into view.'
  else if (!mouse && players.some((p) => p.pinch))
    msg = 'Pinch an end to tune it, or pinch with both hands to draw.'
  if (hint.hidden !== !msg) hint.hidden = !msg
  if (msg) write(hint, msg)
}
let paint = 0,
  lastPaint = 0
function draw() {
  const t = now()
  const intro = mode === 'intro' || mode === 'starting'
  paint = requestAnimationFrame(draw)
  if (!dirty && !view.ringing && t - lastPaint < (intro ? 1 / 30 : 0.1)) return
  if (!intro) info(t)
  if (t - lastSeen > 0.35 && tracks.length) {
    dirty = true
    tracks = []
    players = []
  }
  if (!dirty && !intro && !view.ringing) return
  dirty = false
  lastPaint = t
  view.render(
    t,
    intro ? cover.wires : scene.wires,
    scene.editing,
    scene.draft,
    scene.valid,
    intro,
    tracks,
    players,
  )
}
draw()
function resetInput() {
  dirty = true
  scene.reset()
  tracks = []
  players = []
  dragging = undefined
  origin = undefined
  playing = false
  audio.quiet()
}
function leave(message = '') {
  sequence++
  pedal.close()
  clearTimeout(timeout)
  session?.stop()
  session = undefined
  stream?.getTracks().forEach((t) => {
    t.onended = null
    t.stop()
  })
  stream = undefined
  video.srcObject = null
  resetInput()
  view.clear()
  scene.clear()
  noticeUntil = 0
  mode = 'intro'
  get('hint').hidden = true
  write(privacy, message || 'Camera stays on this device. No microphone needed.')
  privacy.classList.toggle('error', !!message)
  controls()
}
function push(t: number, input: Player[]) {
  dirty = true
  const before = scene.wires.length
  batch = 0
  scene.frame(t, input, true)
  placed(before)
}
function placed(before: number) {
  if (scene.wires.length > before)
    notify(
      mode === 'pointer'
        ? touch
          ? 'Tap or swipe across a string.'
          : 'Sweep the cursor across a string.'
        : 'Flick your index finger across the string.',
      2.4,
    )
  else if (scene.editing) noticeUntil = 0
}
async function start() {
  if (mode === 'starting') {
    leave()
    return
  }
  const ticket = ++sequence
  const active = () => ticket === sequence
  mode = 'starting'
  controls()
  privacy.classList.remove('error')
  write(privacy, 'Allow camera access to begin.')
  timeout = window.setTimeout(() => {
    if (active()) leave('Camera startup timed out. Retry or use the pointer.')
  }, 30000)
  try {
    const ctx = audio.unlock()
    if (!navigator.mediaDevices?.getUserMedia) {
      leave('Camera needs localhost or HTTPS. You can still play by hand with the pointer.')
      return
    }
    const local = await openCamera(navigator.mediaDevices, active)
    if (!active()) {
      local.getTracks().forEach((t) => t.stop())
      return
    }
    stream = local
    const track = local.getVideoTracks()[0]
    track.onended = () => {
      if (active()) leave('Camera disconnected. Reconnect and start again.')
    }
    video.srcObject = local
    await video.play()
    if (!active()) return
    write(privacy, 'Starting hand tracking on this device…')
    const loader = cpuLoader(
      () => cpuDetector(() => false),
      () => directDetector(true, () => false),
      active,
      false,
    )
    const model = await loader.load()
    if (!active()) {
      model.close()
      return
    }
    clearTimeout(timeout)
    mode = 'camera'
    controls()
    session = monitorSession({
      track,
      ctx,
      model,
      video,
      fallback: loader.load,
      continuousGapMs: KEY_FRAME_GAP_MS,
      yieldAfterDetection: loader.direct(),
      predict: false,
      pause() {
        resetInput()
        notify('Tracking paused', 30)
      },
      resume() {
        noticeUntil = 0
      },
      failed(message) {
        if (active()) leave(message)
      },
      emitVisionStats() {},
      emitHandFrame(frame, seen) {
        if (!active()) return
        const before = scene.wires.length
        dirty = true
        lastSeen = now()
        batch = 0
        tracks = seen
        players = scene.hands(frame.time, seen)
        placed(before)
      },
    })
  } catch (error) {
    if (active())
      leave(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Camera access denied. Allow it in site settings or use the pointer.'
          : stream
            ? 'Tracking could not start. Retry or use the pointer.'
            : 'Could not open the camera. Close other camera apps and retry.',
      )
  }
}
camera.onclick = () => void start()
get('exit').onclick = () => leave()
get('pointer').onclick = () => {
  leave()
  audio.unlock()
  mode = 'pointer'
  controls()
  for (const s of cover.wires) scene.seed(s.a, s.b)
  notify(
    touch
      ? 'Tap a string. Drag in empty space to create another.'
      : 'Sweep across a string. Drag empty space to draw or drag an end to tune.',
    6,
  )
}
function undo() {
  if (!scene.wires.length) return
  dirty = true
  const w = scene.undo()
  if (w) audio.damp(w.id)
  origin = undefined
  dragging = undefined
  noticeUntil = 0
}
get('undo').onclick = undo
get('mute').onclick = () => {
  audio.unlock()
  const muted = audio.toggle()
  const el = get('mute')
  el.setAttribute('aria-pressed', String(muted))
  el.title = muted ? 'Unmute sound (M)' : 'Mute sound (M)'
  el.setAttribute('aria-label', el.title)
}
get('full').hidden = !document.fullscreenEnabled
get('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    if (mode === 'pointer' || mode === 'camera') notify('Full screen unavailable.')
  }
}
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? 'Exit full screen' : 'Full screen'
  get('full').title = label + ' (F)'
  get('full').setAttribute('aria-label', label)
})
window.addEventListener('keydown', (e) => {
  pedal.key(e)
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.key === 'Escape') leave()
  if (e.key === 'Backspace') {
    e.preventDefault()
    undo()
  }
  if (e.key.toLowerCase() === 'm') get('mute').click()
  if (e.key.toLowerCase() === 'f') get('full').click()
})
// The pointer drives the same segment intersection, endpoint and pitch code.
// It is also a camera-free way to try the instrument and check the sound.
function locationOf(e: PointerEvent): Point {
  const rect = canvas.getBoundingClientRect()
  const limit = (v: number) => Math.max(0, Math.min(1, v))
  return {
    x: limit((e.clientX - rect.left) / rect.width),
    y: limit((e.clientY - rect.top) / rect.height),
  }
}
const grab = (id: number, p: Point): Player => ({ id, tip: p, pinch: p })
function drag(p: Point) {
  const input = [grab(1, p)]
  if (origin) input.unshift(grab(2, origin))
  push(now(), input)
}
canvas.onpointerdown = (e) => {
  if (mode !== 'pointer' || dragging !== undefined || e.button !== 0) return
  audio.unlock()
  scene.reset()
  dragging = e.pointerId
  canvas.setPointerCapture(e.pointerId)
  const p = locationOf(e)
  const radius = touch ? 0.044 : 0.025
  const end = scene.endpoint(p, radius)
  const wire = scene.segment(p, touch ? 0.035 : 0.013)
  playing = !!wire && !end
  if (playing && wire) {
    batch = 0
    const horizontal = Math.abs(wire.b.x - wire.a.x) > Math.abs(wire.b.y - wire.a.y)
    const axis = horizontal ? 'x' : 'y'
    const at = (p[axis] - wire.a[axis]) / (wire.b[axis] - wire.a[axis])
    hit({ wire, at, speed: 1.05, direction: 1, fraction: 0 })
    push(now(), [{ id: 1, tip: p }])
  } else {
    if (!end) origin = p
    drag(p)
  }
}
canvas.onpointermove = (e) => {
  if (mode !== 'pointer' || (dragging !== undefined && e.pointerId !== dragging)) return
  const p = locationOf(e)
  if (dragging !== undefined && !playing) drag(p)
  else if (dragging !== undefined || e.pointerType === 'mouse') {
    canvas.style.cursor = scene.endpoint(p, 0.025) ? 'grab' : 'crosshair'
    push(now(), [{ id: 1, tip: p }])
  }
}
canvas.onpointerup = (e) => {
  if (mode !== 'pointer' || dragging !== e.pointerId) return
  const p = locationOf(e)
  if (!playing) {
    drag(p)
    push(now() + 0.00001, [
      { id: 1, tip: p },
      { id: 2, tip: origin ?? p },
    ])
  }
  origin = undefined
  dragging = undefined
  playing = false
  scene.reset()
}
canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
  if (dragging === e.pointerId) {
    scene.reset()
    dragging = undefined
    origin = undefined
    playing = false
  }
}
canvas.onpointerleave = () => {
  if (mode === 'pointer' && dragging === undefined) scene.reset()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pedal.suspend()
    resetInput()
  }
})
window.addEventListener('pagehide', () => {
  leave()
  cancelAnimationFrame(paint)
  audio.close()
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) draw()
})
