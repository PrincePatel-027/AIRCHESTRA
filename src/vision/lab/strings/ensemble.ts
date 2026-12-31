import { bus } from '../../../contracts/bus'
import type { NoteEvent, PlayableInstrumentId as Voice } from '../../../contracts/types'
import { createVisionEngine, type VisionEngineOptions } from '../../engine'
import type { VisionFrame, TrackedHand } from '../../hands'
import { BAND_HALF_HEIGHT, TIPS } from '../../gestures/keys'
import { fittedWidth, measureRest, resizeKeys, clampCenter } from '../calibration'
import { createLabChecks } from '../checks'
import {
  createPlayable,
  playableLayout,
  fretAt,
  fretNote,
  FRET_COUNT,
  spatialFrame,
  PAD_TOP,
  PAD_BOTTOM,
} from '../playable'
import { contact } from '../technique'
import { face } from './faces'
import { nameOf, type Point } from './strings'

const keys = 'qwertyuiop[]asd'
const base = playableLayout('keys')
type Owner = { id: string; note: number }
export function ensemble(
  time: () => number,
  mark: (id: Voice, note: number, time: number) => void,
  notify: (msg: string) => void,
) {
  let voice: Voice | undefined,
    serial = 0
  let ready = false,
    repaint = true
  const id = () => 'stage-' + ++serial
  const checks = createLabChecks()
  const held = new Map<string, Owner>()
  const active = new Map<string, { note: number; until: number }>()
  let measuring: ReturnType<typeof measureRest> | undefined
  let keyboard = base,
    layout = base
  const settings = {
    pianoMotion: true,
    center: base.lines[0].y,
    halfHeight: BAND_HALF_HEIGHT,
    travel: 0.025,
  }
  let chord = 0,
    fret = 3
  const fit = document.getElementById('fit')!
  const trails = new Map<string, { note: number; start: number; end: number }>()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  function light(token: string, note: number, until: number) {
    active.set(token, { note, until })
    if (voice === 'keys' && !reduced) trails.set(token, { note, start: time(), end: until })
    repaint = true
  }
  const callbacks: VisionEngineOptions = {
    predict: false,
    now: time,
    id,
    experimentalKeys: settings,
    layoutResolver: { current: () => keyboard, stop() {} },
    emitNote(e) {
      if (!voice || !ready) return
      checks.noteOn(e, layout)
      bus.emit('note:on', e)
      mark(voice, e.note, Math.max(time(), e.time))
      light(
        e.id,
        e.note,
        voice === 'keys' || voice === 'theremin' || voice === 'sitar' ? Infinity : time() + 0.17,
      )
    },
    emitOff(e) {
      checks.noteOff(e)
      const trail = trails.get(e.id)
      if (trail) trail.end = time()
      active.delete(e.id)
      repaint = true
      bus.emit('note:off', e)
    },
    emitBend(e) {
      checks.bend(e)
      bus.emit('note:bend', e)
    },
    emitControl(e) {
      checks.control(e)
      bus.emit('control', e)
    },
    emitCancel(e) {
      active.delete(e.id)
      bus.emit('note:cancel', e)
    },
    emitLog() {},
  }
  const piano = createVisionEngine(callbacks),
    band = createPlayable(callbacks)
  function release(key: string) {
    const hit = held.get(key)
    if (!hit) return
    held.delete(key)
    if (voice === 'keys' || voice === 'theremin' || voice === 'sitar')
      callbacks.emitOff({ id: hit.id, time: time() })
  }
  function reset() {
    piano.reset()
    band.reset(time())
    for (const key of held.keys()) release(key)
    active.clear()
    trails.clear()
    measuring = undefined
    fit.textContent = 'Fit to hands'
    repaint = true
  }
  fit.onclick = () => {
    const cancel = !!measuring
    reset()
    if (!cancel) {
      measuring = measureRest()
      fit.textContent = 'Cancel fit'
      notify('Hold both hands open for two seconds.')
    } else notify('Fit cancelled.')
  }
  function select(next?: Voice) {
    reset()
    voice = next
    ready = false
    chord = 0
    fret = 3
    if (!voice) return
    layout = voice === 'keys' ? keyboard : playableLayout(voice)
    checks.select(voice, layout.rects[0]?.label)
    if (voice === 'theremin') {
      callbacks.emitControl({
        instrument: voice,
        param: 'volume',
        value: checks.state().thereminVolume,
        time: time(),
      })
    }
  }
  function frame(frame: VisionFrame) {
    if (!voice || !ready) return
    if (measuring) {
      const r = measuring(frame.time, frame.tracks ?? [])
      notify(r.message)
      if (r.done) {
        reset()
        if (r.center !== undefined && r.travel !== undefined) {
          const height = r.keyHeight ?? BAND_HALF_HEIGHT * 200
          settings.center = clampCenter(r.center, height) / 100
          settings.halfHeight = height / 200
          settings.travel = r.travel / 1000
          const width =
            r.width ?? (r.span === undefined ? 100 : fittedWidth(base, r.span, r.extent))
          layout = keyboard = resizeKeys(base, width, r.horizontal)
        }
      }
      return
    }
    if (voice === 'keys') piano.push(frame)
    else {
      checks.frame(spatialFrame(frame, voice), layout)
      if (voice === 'guitar') layout = playableLayout(voice, checks.state().guitarChordDegree)
      band.push(frame, layout)
    }
  }
  function note(index: number) {
    if (voice === 'sitar') return index < FRET_COUNT ? fretNote(index) : undefined
    if (voice === 'theremin') return index < keys.length ? 48 + index : undefined
    return layout.lines[index]?.resolvedNote
  }
  function down(key: string, n: number | undefined) {
    if (!voice || !ready || measuring || n === undefined || held.get(key)?.note === n) return
    release(key)
    const e: NoteEvent = {
      id: id(),
      instrument: voice,
      note: n,
      velocity: 0.83,
      source: 'keyboard',
      time: time(),
    }
    held.set(key, e)
    callbacks.emitNote(e)
  }
  function point(key: string, p: Point, previous?: Point) {
    if (!voice || !ready) return
    if (voice === 'guitar' || voice === 'sitar') {
      if (p.x < 0.5) {
        const r = layout.rects.find((r) => p.x >= r.x0 && p.x < r.x1 && p.y >= r.y0 && p.y < r.y1)
        if (voice === 'guitar' && r && r.degree !== undefined)
          layout = playableLayout(voice, (chord = r.degree))
        if (voice === 'sitar' && r) fret = fretAt(layout, p) ?? fret
        repaint = true
        return
      }
      const rows = previous && previous.y > p.y ? [...layout.lines].reverse() : layout.lines
      for (const line of rows) {
        if (p.x < line.x0 || p.x > line.x1) continue
        if (
          previous
            ? previous.x >= line.x0 && previous.y < line.y !== p.y < line.y
            : Math.abs(line.y - p.y) < 0.023
        ) {
          release(key)
          down(key, voice === 'sitar' ? fretNote(fret) : line.resolvedNote)
        }
      }
      return
    }
    if (voice === 'theremin') {
      if (p.x < 0.5) {
        callbacks.emitControl({
          instrument: voice,
          param: 'volume',
          value: Math.max(0, Math.min(1, (0.9 - p.y) / 0.8)),
          time: time(),
        })
      } else {
        down(key, 60)
        callbacks.emitBend({
          instrument: voice,
          noteId: held.get(key)?.id,
          semitones: (24 * (p.x - 0.73)) / 0.46,
          time: time(),
        })
      }
      repaint = true
      return
    }
    const inside =
      voice === 'keys'
        ? Math.abs(p.y - settings.center) <= settings.halfHeight
        : p.y >= PAD_TOP && p.y <= PAD_BOTTOM
    const line = inside ? layout.lines.find((l) => p.x >= l.x0 && p.x < l.x1) : undefined
    if (!line) release(key)
    else down(key, line.resolvedNote)
  }
  function render(canvas: HTMLCanvasElement, tracks: TrackedHand[], camera: boolean) {
    const g = canvas.getContext('2d')!,
      w = canvas.width,
      h = canvas.height
    const playing = new Set<number>()
    repaint = false
    for (const [id, l] of active) {
      if (l.until <= time()) active.delete(id)
      else {
        playing.add(l.note)
        if (l.until !== Infinity) repaint = true
      }
    }
    g.save()
    g.resetTransform()
    if (voice === 'keys') {
      g.clearRect(0, 0, w, h)
      const top = (settings.center - settings.halfHeight) * h,
        height = settings.halfHeight * 2 * h
      const now = time()
      for (const [token, t] of trails) {
        if (t.end + 1.35 < now) {
          trails.delete(token)
          continue
        }
        const line = layout.lines.find((l) => l.resolvedNote === t.note)
        if (!line || camera) continue
        const a = Math.max(0, 1 - (now - t.start) / 1.35) * top
        const b = Math.min(1, 1 - (now - t.end) / 1.35) * top
        const x = (w * (line.x0 + line.x1)) / 2,
          width = (line.x1 - line.x0) * w * 0.68
        const color = ['#80edd3', '#ffaf79', '#bfacff'][t.note % 3]
        const glow = g.createLinearGradient(0, 0, 0, top)
        glow.addColorStop(0, color + '00')
        glow.addColorStop(1, color)
        g.beginPath()
        g.roundRect(x - width / 2, a, width, Math.max(3, b - a), 5)
        g.fillStyle = glow
        g.fill()
        if (a > 0 || t.end !== Infinity) repaint = true
      }
      for (const [i, l] of layout.lines.entries()) {
        const x = l.x0 * w,
          width = (l.x1 - l.x0) * w,
          n = l.resolvedNote!,
          on = playing.has(n)
        const color = ['#80edd3', '#ffaf79', '#bfacff'][n % 3]
        if (!camera) {
          g.fillStyle = '#d3d4f115'
          g.fillRect(x, 0, 1, top)
          g.fillStyle = '#aaa79e'
          g.beginPath()
          g.roundRect(x + 1, top + 6, width - 2, height, Math.min(7, width / 5))
          g.fill()
        }
        g.fillStyle = on ? color : camera ? '#f6f4e5c7' : '#f4f2e9'
        g.beginPath()
        g.roundRect(x + 1, top + (on ? 5 : 0), width - 2, height, Math.min(7, width / 5))
        g.fill()
        g.fillStyle = '#191a1a'
        g.textAlign = 'center'
        g.font = '600 ' + Math.max(10, Math.min(w / 53, width / 2)) + 'px system-ui'
        g.fillText(nameOf(n), x + width / 2, top + height * 0.84)
        if (!camera) {
          g.font = Math.max(10, Math.min(17, width / 3)) + 'px monospace'
          g.fillText(keys[i].toUpperCase(), x + width / 2, top + height * 0.26)
        }
      }
      for (const t of tracks)
        for (const tip of TIPS) {
          const p = t.hand.landmarks[tip]
          g.beginPath()
          g.arc(p.x * w, p.y * h, Math.max(5, w / 95), 0, 2 * Math.PI)
          g.fillStyle = '#ff8052'
          g.strokeStyle = '#131315'
          g.lineWidth = 3
          g.fill()
          g.stroke()
        }
    } else if (voice) {
      const state = checks.state()
      if (!camera) {
        state.guitarChordDegree = chord
        state.sitarFret = fret
        if (voice === 'sitar' && playing.size) state.sitarBend = 0
      }
      g.clearRect(0, 0, w, h)
      face(
        g,
        layout,
        state,
        tracks.map((t) => contact(t, voice!)),
        playing,
        camera,
      )
    }
    g.restore()
  }
  return {
    select,
    reset,
    frame,
    render,
    point,
    release,
    get voice() {
      return voice
    },
    get dirty() {
      return repaint
    },
    loaded() {
      ready = true
    },
    echo(n: number) {
      light('echo-' + n, n, time() + 0.14)
    },
    key(e: KeyboardEvent) {
      if (!voice || e.ctrlKey || e.altKey || e.metaKey) return false
      const k = e.key.toLowerCase(),
        i = keys.indexOf(k)
      if (i < 0 || note(i) === undefined) return false
      if (e.type === 'keyup') release(k)
      else if (!e.repeat) down(k, note(i))
      return true
    },
  }
}
