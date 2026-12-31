import type { PlayableInstrumentId as Voice } from '../../../contracts/types'
import { ensemble } from './ensemble'
import type { Layer } from './projects'
import type { Rhythm } from './rhythm'
import { SAMPLE_RATE } from '../../../contracts/constants'
import { shelf } from './shelf'
import type { Loaded, Project } from './projects'
import { KEY_FRAME_GAP_MS } from '../../gestures/keys'
import type { TrackedHand } from '../../hands'
import { cpuDetector, directDetector } from '../detector'
import { monitorSession } from '../session'
import { cpuLoader, openCamera } from '../startup'
import { strings, LIMIT, type Player, type Point, type Strike } from './strings'
import { circlePen, outline, percussion, sounds, type DrumHit, type Sound, type Pad } from './drums'
import { ink } from './drumView'
import { stage } from './stage'
import { loopPedal } from './loop'
import { instrument } from './sound'

const get = (id: string) => document.getElementById(id)!
const video = document.querySelector('video')!
const surface = get('surface'),
  camera = get('camera'),
  privacy = get('privacy')
const canvas = document.querySelector<HTMLCanvasElement>('#surface canvas')!
const view = stage(canvas),
  audio = instrument()
const touch = matchMedia('(pointer:coarse)').matches
if (touch) {
  get('pointer').querySelector('span')!.textContent = 'Touch'
  get('ready').lastChild!.textContent = 'Play by touch'
}
const band = ensemble(
  audio.time,
  (instrument, note, when) => pedal.mark({ instrument, note }, audio.captureNote(when)),
  notify,
)
const otherPointers = new Map<number, Point>()
let rack: Promise<import('../../../contracts/api').InstrumentRack> | undefined
let sync: ((layers: Layer[], rhythm: Rhythm) => void) | undefined
let request = 0
export function connect(
  init: (
    ctx: AudioContext,
    output: GainNode,
  ) => Promise<import('../../../contracts/api').InstrumentRack>,
  project: NonNullable<typeof sync>,
) {
  sync = project
  audio.configure((ctx, out) => {
    rack = init(ctx, out)
    void rack
      .then((r) => {
        audio.connectRack(r.output)
        refresh()
      })
      .catch(() => notify('Instrument rack unavailable. Air Stage is still playable.'))
  })
  controls()
}
function refresh() {
  sync?.(pedal.layers(), pedal.rhythm)
}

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
const pedal = loopPedal(
  audio,
  (s) => {
    if (audio.muted) return
    if ('instrument' in s) {
      if (band.voice === s.instrument) band.echo(s.note)
    } else if (!band.voice) view.echo(s, now())
  },
  notify,
  () => {
    refresh()
    void projects.save()
  },
)
function hit(s: Strike) {
  const delay = 0.008 * batch++
  view.splash(s, now() + delay)
  pedal.mark(s, audio.pluck(s, delay))
  noticeUntil = 0
}
function beat(s: DrumHit) {
  view.beat(s, now())
  pedal.mark(s, audio.strike(s))
  noticeUntil = 0
}
const kit = percussion(beat)
const pen = circlePen()
const objects: ('pad' | 'wire')[] = []
const picker = get('sound') as HTMLSelectElement
for (const [key, label] of Object.entries(sounds)) picker.add(new Option(label, key))
const sound = () => picker.value as Sound
let aspectRatio = 1
const scene = strings(hit, audio.retune)
const cover = strings(() => {})
const duration = get('length') as HTMLSelectElement
const cycles = get('cycles') as HTMLSelectElement
function snapshot(): Project {
  const strings = scene.snapshot(),
    drums = kit.snapshot()
  return {
    ...(pedal.rhythm.sync ? { v: 3 as const, rhythm: pedal.rhythm } : { v: 2 as const }),
    rate: SAMPLE_RATE,
    wires: strings.wires,
    pads: drums.pads,
    nextWire: strings.next,
    nextPad: drums.next,
    sound: sound(),
    duration: Number(duration.value),
    cycles: Number(cycles.value),
    order: [...objects],
    layers: pedal.layers(),
  }
}
function replace(doc?: Loaded) {
  resetInput()
  view.clear()
  scene.clear()
  kit.clear()
  objects.length = 0
  noticeUntil = 0
  pedal.load(doc)
  refresh()
  if (!doc) return
  const d = doc.data
  scene.restore(d.wires, d.nextWire)
  kit.restore(d.pads, d.nextPad)
  objects.push(...d.order)
  for (const pad of d.pads) audio.warm(pad.sound)
  picker.value = d.sound
  duration.value = String(d.duration)
  cycles.value = String(d.cycles)
  colorKit()
}
const projects = shelf({ snapshot, replace, reset: resetInput, busy: () => pedal.busy, notify })
cycles.onchange = () => void projects.save()

const write = (el: HTMLElement, s: string) => {
  if (el.textContent !== s) el.textContent = s
}
let coverPads: Pad[] = []
function size() {
  const aspect = video.videoWidth / video.videoHeight
  const { clientWidth: rw, clientHeight: rh } = get('room')
  if (!rw || !rh) return
  const width = mode === 'camera' && aspect ? Math.min(rw, rh * aspect) : rw
  const height = mode === 'camera' && aspect ? width / aspect : rh
  surface.style.width = width + 'px'
  surface.style.height = height + 'px'
  dirty = true
  view.resize()
  aspectRatio = width / height
  scene.setAspect(aspectRatio)
  kit.setAspect(aspectRatio)
  pen.clear()
  coverPads = [
    { id: 0, sound: 'tabla', center: { x: 0.21, y: 0.32 }, radius: 0.155 },
    { id: 1, sound: 'snare', center: { x: 0.79, y: 0.685 }, radius: 0.135 },
  ]
  cover.clear()
  cover.setAspect(width / height)
  cover.seed({ x: 0.105, y: 0.68 }, { x: 0.745, y: 0.215 })
  cover.seed({ x: 0.24, y: 0.81 }, { x: 0.865, y: 0.335 })
  cover.seed({ x: 0.365, y: 0.235 }, { x: 0.636, y: 0.755 })
}
new ResizeObserver(size).observe(get('room'))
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
  get('projects').hidden = mode === 'starting'
  if (live) pedal.open()
  document.body.dataset.mode = mode
  canvas.setAttribute('aria-label', help())
  get('pointer').setAttribute('aria-pressed', String(mode === 'pointer'))
  camera.setAttribute('aria-pressed', String(mode === 'camera'))
  get('ready').hidden = mode !== 'intro'
  get('fit').hidden = mode !== 'camera' || band.voice !== 'keys'
  get('focus').hidden = !live
  if (!live) focusMode(false)
  get('fps').hidden = mode !== 'camera'
  if (mode !== 'camera') write(get('fps'), '')
  privacy.hidden = live
  if (live) privacy.classList.remove('error')
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-voice]')) {
    const on = el.dataset.voice === (band.voice ?? 'stage')
    el.setAttribute('aria-pressed', String(on))
    el.disabled = mode === 'starting'
    if (on) write(document.querySelector('h1')!, el.querySelector('span')!.textContent!)
  }
  write(get('how'), help())
  video.hidden = mode !== 'camera'
  get('kit').hidden = !live || !!band.voice
  get('exit').hidden = get('foot').hidden = !live
  get('undo').hidden = !live || !objects.length
  write(camera.querySelector('span')!, mode === 'starting' ? 'Cancel' : 'Camera')
  size()
}
function info(t: number) {
  const n = scene.wires.length
  const mouse = mode === 'pointer'
  const visible = t - lastSeen < 0.35 ? tracks.length : 0
  write(
    get('indicator'),
    mouse ? (touch ? 'Touch' : 'Mouse') : visible + (visible === 1 ? ' hand' : ' hands'),
  )
  const drums = kit.pads.length
  const names = []
  if (n || !drums) names.push(n + (n === 1 ? ' string' : ' strings'))
  if (drums) names.push(drums + (drums === 1 ? ' drum' : ' drums'))
  write(get('count'), band.voice ? '' : names.join(' · '))
  const undo = get('undo')
  if (undo.hidden !== !objects.length) undo.hidden = !objects.length
  const hint = get('hint')
  if (pen.path.length >= 2) noticeUntil = 0
  if (t < noticeUntil) {
    hint.hidden = false
    return
  }
  if (band.voice) {
    hint.hidden = true
    return
  }
  let msg = ''
  if (outline(pen.path, aspectRatio)) msg = 'Release to place the ' + sounds[sound()].toLowerCase()
  else if (scene.draft)
    msg = scene.valid ? 'Release for a string. Close a circle for a drum.' : 'Pull farther apart'
  else if (scene.editing)
    msg = mouse ? 'Drag to tune. Release to place.' : 'Move to tune. Flick with your free hand.'
  else if (pen.path.length > 1)
    msg = 'Close the circle and release, or pinch with both hands for a string.'
  else if (!mouse && !visible && !objects.length) msg = 'Show a hand to begin.'
  else if (!objects.length)
    msg = mouse
      ? 'Drag a line for a string or draw a circle for a drum.'
      : 'Pinch and draw a circle for a drum. Pinch with both hands for a string.'
  else if (!mouse && players.some((p) => p.pinch))
    msg = 'Draw a circle, pinch an end to tune, or pinch with both hands for a string.'
  else if (n === LIMIT) msg = 'Eight strings placed. Undo one to draw another.'
  if (hint.hidden !== !msg) hint.hidden = !msg
  if (msg) write(hint, msg)
}
let paint = 0,
  lastPaint = 0
function draw() {
  const t = now()
  if (band.voice && band.dirty) dirty = true
  const intro = mode === 'intro' || mode === 'starting'
  paint = requestAnimationFrame(draw)
  if (!dirty && !view.ringing && t - lastPaint < (intro ? 1 / 30 : 0.1)) return
  if (!intro) info(t)
  if (t - lastSeen > 0.35 && tracks.length) {
    dirty = true
    tracks = []
    players = []
    if (band.voice) band.reset()
  }
  if (!dirty && !intro && !view.ringing) return
  dirty = false
  lastPaint = t
  if (!intro && band.voice) {
    band.render(canvas, tracks, mode === 'camera')
    return
  }
  const shape = outline(pen.path, aspectRatio)
  view.render(
    t,
    intro ? cover.wires : scene.wires,
    scene.editing,
    scene.draft,
    scene.valid,
    intro,
    tracks,
    players,
    {
      pads: intro ? coverPads : kit.pads,
      mallets: tracks.length ? kit.mallets : [],
      path: pen.path,
      sound: sound(),
      preview: shape ? { ...shape, id: -1, sound: sound() } : undefined,
    },
  )
}
draw()
function resetInput() {
  band.reset()
  otherPointers.clear()
  dirty = true
  scene.reset()
  kit.reset()
  pen.clear()
  tracks = []
  players = []
  dragging = undefined
  origin = undefined
  playing = false
  audio.quiet()
}
let switching = false
function leave(message = '', toPointer = false) {
  const disconnected = mode === 'camera' && !!message
  sequence++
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
  // An unexpected camera failure must not discard the in-memory project,
  // especially when storage is full and WAV export is the only backup.
  if (disconnected || switching || toPointer) {
    switching = false
    if (disconnected) pedal.suspend()
    mode = 'pointer'
    controls()
    if (message) notify(message, 8)
    return
  }
  if (mode === 'camera' || mode === 'pointer') projects.leave()
  pedal.close()
  band.select()
  request++
  write(get('sample'), '')
  get('retry').hidden = true
  refresh()
  view.clear()
  scene.clear()
  kit.clear()
  objects.length = 0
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
  const tuning = scene.editing && !scene.draft
  scene.frame(t, input, true)
  if (tuning && !scene.editing) void projects.save()
  placed(before)
}
function placed(before: number) {
  if (scene.wires.length > before) {
    objects.push('wire')
    void projects.save()
    notify(
      mode === 'pointer'
        ? touch
          ? 'Tap or swipe across a string.'
          : 'Sweep the cursor across a string.'
        : 'Flick your index finger across the string.',
      2.4,
    )
  } else if (scene.editing) noticeUntil = 0
}
function placePad(shape?: Pick<Pad, 'center' | 'radius'>) {
  const name = sound()
  if (!(shape ? kit.place(name, shape) : kit.add(name))) {
    notify(
      kit.pads.length >= 6
        ? 'Six drums placed. Undo one to draw another.'
        : 'Draw a circle in a free spot.',
    )
    return
  }
  dirty = true
  audio.warm(name)
  objects.push('pad')
  void projects.save()
  notify(
    mode === 'pointer'
      ? 'Tap the drum to play it.'
      : name === 'tabla'
        ? 'Strike down with your palm. Aim for the middle or the side.'
        : 'Swing the glowing stick down through the drum.',
    3,
  )
}
function colorKit() {
  get('kit').style.setProperty('--drum', ink[sound()])
  get('add-pad').title = 'Add ' + sounds[sound()] + ' (D)'
  dirty = true
}
colorKit()
picker.onchange = () => {
  void projects.save()
  colorKit()
  notify(
    mode === 'camera'
      ? 'Pinch, trace a circle and release. Or press + to place it.'
      : 'Draw a circle in empty space or press + to place it.',
  )
}
get('add-pad').onclick = () => placePad()
async function start() {
  if (mode === 'starting') {
    leave()
    return
  }
  if (mode === 'camera') return
  if (pedal.busy) {
    notify('Finish the take before switching inputs.')
    return
  }
  switching = mode === 'pointer'
  resetInput()
  get('hint').hidden = true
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
    if (!switching) projects.enter()
    switching = false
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
      emitVisionStats(s) {
        write(get('fps'), Math.round(s.fps) + ' FPS')
      },
      emitHandFrame(frame, seen) {
        if (!active() || projects.visible || helpDialog.open) return
        const before = scene.wires.length
        dirty = true
        lastSeen = now()
        batch = 0
        tracks = seen
        if (band.voice) {
          band.frame({ ...frame, tracks: seen })
          return
        }
        const tuning = scene.editing && !scene.draft
        const editing = !!scene.editing
        players = scene.hands(frame.time, seen)
        if (tuning && !scene.editing) void projects.save()
        const shape = pen.frame(frame.time, players, aspectRatio, editing || !!scene.editing)
        if (shape) placePad(shape)
        else kit.frame(frame.time, seen, players)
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
function help() {
  const camera = mode === 'camera'
  switch (band.voice) {
    case 'keys':
      return camera
        ? 'Fit to hands, then bend a finger to play. Extend it to release.'
        : 'Hold a piano key or use Q through ] and A S D. Play several together for a chord.'
    case 'drumkit':
      return camera
        ? 'Close each hand around a virtual stick and strike down.'
        : 'Tap a drum or use Q W E R T Y U I to play the kit.'
    case 'tabla':
      return camera
        ? 'Tap down with your palms. Aim at a different zone for each bol.'
        : 'Tap a zone on either drum, or use Q W E R T.'
    case 'guitar':
      return camera
        ? 'Choose a chord on the left and strum up or down on the right.'
        : 'Click a chord, then drag across the strings or play them with Q W E R T Y.'
    case 'sitar':
      return camera
        ? 'Choose a fret on the left. Pluck on the right and pull down to bend.'
        : 'Select a fret and pluck the string, or use Q W E R T Y U.'
    case 'theremin':
      return camera
        ? 'Move your right hand sideways for pitch. Lift your left hand for volume.'
        : 'Drag on the right for pitch. Drag on the left for volume.'
    default:
      return camera
        ? 'Pinch with both hands for a string. Trace a circle with one hand for a drum.'
        : 'Sweep across strings to pluck. Drag a line to add a string or draw a circle for a drum.'
  }
}
const helpDialog = get('help') as HTMLDialogElement
get('guide').onclick = () => {
  resetInput()
  helpDialog.showModal()
}
async function choose(voice?: Voice) {
  if (mode === 'starting') return
  if (mode === 'intro') pointer()
  resetInput()
  view.clear()
  band.select(voice)
  controls()
  noticeUntil = 0
  const token = ++request
  get('retry').hidden = true
  write(get('sample'), voice ? 'Loading…' : '')
  if (!voice) return
  try {
    const engine = await rack
    if (!engine) throw Error('No live rack')
    await engine.load([voice])
    if (request !== token) return
    band.loaded()
    write(get('sample'), voice === 'theremin' ? 'Synth' : 'Samples')
    dirty = true
  } catch {
    if (request !== token) return
    write(get('sample'), 'Unavailable')
    get('retry').hidden = false
  }
}
get('retry').onclick = () => void choose(band.voice)
const voices = [...document.querySelectorAll<HTMLButtonElement>('[data-voice]')]
for (const el of voices)
  el.onclick = () =>
    void choose(el.dataset.voice === 'stage' ? undefined : (el.dataset.voice as Voice))

async function exitStage() {
  const ticket = sequence
  if ((await projects.canLeave()) && ticket === sequence) leave()
}
get('exit').onclick = () => void exitStage()
get('pointer').onclick = get('ready').onclick = pointer
function pointer() {
  if (mode === 'pointer') return
  if (pedal.busy) {
    notify('Finish the take before switching inputs.')
    return
  }
  if (mode === 'camera' || mode === 'starting') {
    leave('', mode === 'camera')
    if (document.body.classList.contains('live')) return
  }
  audio.unlock()
  mode = 'pointer'
  const restored = projects.enter()
  controls()
  if (restored) return
  for (const s of cover.wires) {
    scene.seed(s.a, s.b)
    objects.push('wire')
  }
  kit.restore(
    coverPads.map((p) => ({ ...p })),
    2,
  )
  for (const pad of coverPads) {
    audio.warm(pad.sound)
    objects.push('pad')
  }
  dirty = true
}
function undo() {
  if (!objects.length) return
  dirty = true
  pen.clear()
  if (objects.pop() === 'pad') {
    scene.reset()
    kit.undo()
  } else {
    const w = scene.undo()
    if (w) audio.damp(w.id)
  }
  playing = false
  origin = undefined
  dragging = undefined
  noticeUntil = 0
  void projects.save()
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
function focusMode(enabled: boolean) {
  document.body.classList.toggle('focused', enabled)
  const control = get('focus')
  control.setAttribute('aria-pressed', String(enabled))
  control.title = enabled ? 'Show studio (V)' : 'Focus on instrument (V)'
  write(control.querySelector('span')!, enabled ? 'Show studio' : 'Focus')
}
get('focus').onclick = () => focusMode(!document.body.classList.contains('focused'))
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
  if (
    projects.visible ||
    helpDialog.open ||
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLSelectElement
  )
    return
  if (band.key(e)) {
    e.preventDefault()
    return
  }
  if (pedal.panelKey(e)) return
  if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[1-7]$/.test(e.key)) {
    if (!e.repeat) voices[Number(e.key) - 1].click()
    return
  }
  if (e.key === '?') {
    get('guide').click()
    return
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (!e.repeat) projects.show()
    return
  }
  pedal.key(e)
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
  if ((e.key.toLowerCase() === 'd' || e.key === '+') && !get('kit').hidden) placePad()
  if (e.key.toLowerCase() === 'p') projects.show()
  if (e.key.toLowerCase() === 'v' && !get('focus').hidden) get('focus').click()
  if (e.key === 'Escape') {
    if (document.body.classList.contains('focused')) focusMode(false)
    else void exitStage()
  }
  if (!band.voice && e.key === 'Backspace') {
    e.preventDefault()
    undo()
  }
  if (e.key.toLowerCase() === 'm') get('mute').click()
  if (e.key.toLowerCase() === 'f') get('full').click()
})
window.addEventListener('keyup', (e) => band.release(e.key.toLowerCase()))
window.addEventListener('blur', () => {
  if (band.voice) resetInput()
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
  if (origin) {
    pen.push(p, aspectRatio)
    input.unshift(grab(2, origin))
  }
  push(now(), input)
}
canvas.onpointerdown = (e) => {
  if (mode === 'intro' && e.button === 0) pointer()
  if (band.voice && mode === 'pointer' && e.button === 0) {
    canvas.setPointerCapture(e.pointerId)
    const p = locationOf(e)
    otherPointers.set(e.pointerId, p)
    band.point(String(e.pointerId), p)
    return
  }
  if (mode !== 'pointer' || dragging !== undefined || e.button !== 0) return
  audio.unlock()
  scene.reset()
  const p = locationOf(e)
  if (kit.tap(p)) return
  dragging = e.pointerId
  canvas.setPointerCapture(e.pointerId)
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
  if (band.voice) {
    const prev = otherPointers.get(e.pointerId)
    if (prev) {
      const p = locationOf(e)
      band.point(String(e.pointerId), p, prev)
      otherPointers.set(e.pointerId, p)
    }
    return
  }
  if (mode !== 'pointer' || (dragging !== undefined && e.pointerId !== dragging)) return
  if (dragging === undefined && e.buttons) return
  const p = locationOf(e)
  if (dragging !== undefined && !playing) drag(p)
  else if (dragging !== undefined || e.pointerType === 'mouse') {
    canvas.style.cursor = kit.atPoint(p)
      ? 'pointer'
      : scene.endpoint(p, 0.025)
        ? 'grab'
        : 'crosshair'
    push(now(), [{ id: 1, tip: p }])
  }
}
canvas.onpointerup = (e) => {
  if (otherPointers.delete(e.pointerId)) band.release(String(e.pointerId))
  if (mode !== 'pointer' || dragging !== e.pointerId) return
  const p = locationOf(e)
  if (!playing) {
    drag(p)
    const shape = outline(pen.path, aspectRatio)
    if (shape) {
      scene.reset()
      placePad(shape)
    } else
      push(now() + 0.00001, [
        { id: 1, tip: p },
        { id: 2, tip: origin ?? p },
      ])
  }
  origin = undefined
  dragging = undefined
  playing = false
  pen.clear()
  scene.reset()
  dirty = true
}
canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
  if (otherPointers.delete(e.pointerId)) band.release(String(e.pointerId))
  if (dragging === e.pointerId) {
    scene.reset()
    pen.clear()
    dirty = true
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
window.addEventListener('beforeunload', (e) => {
  if (projects.unsaved) {
    e.preventDefault()
    e.returnValue = true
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
