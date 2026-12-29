import type {
  NoteEvent,
  NoteOff,
  PitchBend,
  ControlChange,
  PlayableInstrumentId,
} from '../../contracts/types'
import { degreeToMidi } from '../../contracts/instruments'
import { DEFAULT_KEY, DEFAULT_SCALE } from '../../contracts/constants'
import { resolveInstrumentLayout, type ResolvedInstrument } from '../layouts'
import { expired, type VisionFrame } from '../hands'
import { KEY_FRAME_GAP_MS } from '../gestures/keys'
import { contact, type Contact, type Point } from './technique'

export const PAD_TOP = 0.48
export const PAD_BOTTOM = 0.8
export const FRET_COUNT = 7
const maxGap = KEY_FRAME_GAP_MS / 1000
type Sample = Point & { time: number }
type TrackState = {
  last: Sample
  anchor: Sample
  locked: boolean
  bottom: number
  sides: Map<string, number>
}
type Events = {
  id(): string
  emitNote(e: NoteEvent): void
  emitOff(e: NoteOff): void
  emitBend(e: PitchBend): void
  emitControl(e: ControlChange): void
}
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const contains = (r: { x0: number; x1: number; y0: number; y1: number }, p: Point) =>
  p.x >= r.x0 && p.x < r.x1 && p.y >= r.y0 && p.y < r.y1
export const fretNote = (position: number) => degreeToMidi(DEFAULT_KEY, DEFAULT_SCALE, position - 3)

// Lab layouts deliberately differ from frozen instrument geometry. Production stays unchanged.
export type LabLayout = ResolvedInstrument & { fretCount?: number }
export function fretAt(layout: LabLayout, tip: Point | undefined): number | undefined {
  const fret = layout.rects.find((r) => r.id === 'fret')
  if (!fret || !tip || !contains(fret, tip)) return
  const count = layout.fretCount ?? 15
  const distance = layout.lineHand === 'Right' ? tip.x - fret.x0 : fret.x1 - tip.x
  return Math.min(count - 1, Math.floor((distance * count) / (fret.x1 - fret.x0)))
}
export function playableLayout(id: PlayableInstrumentId, chord = 0): LabLayout {
  const l = resolveInstrumentLayout(id, DEFAULT_KEY, DEFAULT_SCALE, false, chord)
  if (id === 'tabla' || id === 'drumkit')
    return {
      ...l,
      lines: l.lines.map((line, i) => ({
        ...line,
        x0:
          id === 'tabla'
            ? [0.04, 0.255, 0.53, 0.673, 0.817][i]
            : 0.04 + (i * 0.92) / l.lines.length,
        x1:
          id === 'tabla'
            ? [0.255, 0.47, 0.673, 0.817, 0.96][i]
            : 0.04 + ((i + 1) * 0.92) / l.lines.length,
        y: 0.64,
      })),
    }
  if (id === 'sitar')
    return {
      ...l,
      fretCount: FRET_COUNT,
      rects: l.rects.map((r) => ({ ...r, x0: 0.04, x1: 0.49, y0: 0.28, y1: 0.6 })),
      lines: l.lines.map((r) => ({ ...r, x0: 0.53, x1: 0.96, y: 0.58 })),
    }
  if (id === 'guitar')
    return {
      ...l,
      lines: l.lines.map((r, i) => ({ ...r, x0: 0.52, x1: 0.96, y: 0.405 + i * 0.046 })),
      rects: l.rects.map((r, i) => ({ ...r, label: ['C', 'F', 'G', 'Am'][i], x0: 0.04, x1: 0.4 })),
    }
  return l
}

// Spatial roles avoid requiring a particular MediaPipe handedness label.
export function spatialFrame(frame: VisionFrame, instrument?: PlayableInstrumentId): VisionFrame {
  const tracks = (frame.tracks ?? []).map((t) => {
    const p = instrument ? contact(t, instrument) : t.hand.landmarks[8]
    const landmarks = [...t.hand.landmarks]
    landmarks[8] = { ...landmarks[8], x: p.x, y: p.y }
    return {
      ...t,
      hand: {
        ...t.hand,
        landmarks,
        handedness: p.x < 0.5 ? ('Left' as const) : ('Right' as const),
      },
    }
  })
  // Only one hand controls each side, prefer the one farther inside its half.
  const sorted = [...tracks].sort(
    (a, b) => Math.abs(b.hand.landmarks[8].x - 0.5) - Math.abs(a.hand.landmarks[8].x - 0.5),
  )
  return {
    ...frame,
    tracks,
    hands: (['Left', 'Right'] as const).flatMap(
      (s) => sorted.find((t) => t.hand.handedness === s)?.hand ?? [],
    ),
  }
}

export function createPlayable(events: Events) {
  const states = new Map<number, TrackState>()
  let active: { id: string; note: number; hand: number; time: number; fretY?: number } | undefined
  let departing: number | undefined
  let volume = 0.8
  let lastInstrument: PlayableInstrumentId | undefined
  const off = (time: number) => {
    if (active) {
      events.emitOff({ id: active.id, time })
      active = undefined
    }
  }
  const reset = (time: number) => {
    off(time)
    states.clear()
    departing = undefined
    volume = 0.8
    lastInstrument = undefined
  }
  const start = (
    instrument: PlayableInstrumentId,
    note: number,
    time: number,
    velocity: number,
  ) => {
    const id = events.id()
    events.emitNote({ id, note, time, velocity, instrument, source: 'gesture' })
    return id
  }
  // A slow camera can still see a complete stroke. Only join adjacent
  // observations from the same track. Never bridge an actual missing frame.
  function prepare(layout: ResolvedInstrument, time: number, ids: number[]) {
    if (lastInstrument !== layout.id) {
      reset(time)
      lastInstrument = layout.id
    }
    for (const [id, state] of states)
      if (!ids.includes(id) || time - state.last.time > maxGap + 1e-9) states.delete(id)
  }
  function advance(id: number, sample: Sample) {
    const state = states.get(id)
    if (!state) {
      states.set(id, {
        last: sample,
        anchor: sample,
        locked: false,
        bottom: sample.y,
        sides: new Map(),
      })
      return
    }
    const previous = state.last
    if (sample.time <= previous.time) return
    state.last = sample
    return { state, previous }
  }
  function strike(time: number, contacts: Contact[], layout: ResolvedInstrument) {
    prepare(
      layout,
      time,
      contacts.map((c) => c.id),
    )
    for (const p of contacts) {
      const sample = { x: p.x, y: p.y, time }
      const step = advance(p.id, sample)
      if (!step) continue
      const { state, previous } = step
      if (state.locked) {
        state.bottom = Math.max(state.bottom, p.y)
        if (state.bottom - p.y >= 0.025) {
          state.locked = false
          state.anchor = sample
        }
        continue
      }
      // A fresh attack after holding still should use its own speed.
      if (time - state.anchor.time > maxGap || previous.y <= state.anchor.y + 0.004)
        state.anchor = previous
      if (p.y <= state.anchor.y) state.anchor = sample
      const travel = p.y - state.anchor.y
      const speed = travel / Math.max(0.001, time - state.anchor.time)
      if (
        travel < 0.027 ||
        speed < 0.19 ||
        p.y <= previous.y ||
        p.y < PAD_TOP ||
        previous.y > PAD_BOTTOM
      )
        continue
      // A fast stick may pass the whole drum between two camera frames.
      const ratio = Math.min(1, Math.max(0, (PAD_TOP - previous.y) / (p.y - previous.y)))
      const x = p.y <= PAD_BOTTOM ? p.x : previous.x + (p.x - previous.x) * ratio
      if (Math.abs(p.x - state.anchor.x) > travel * 1.15 + 0.014) {
        state.anchor = sample
        continue
      }
      const pad = layout.lines.find((l) => x >= l.x0 && x < l.x1)
      if (pad?.resolvedNote === undefined) continue
      start(layout.id, pad.resolvedNote, time, Math.min(1, 0.35 + 0.38 * speed + 1.3 * travel))
      state.locked = true
      state.bottom = p.y
    }
  }
  return {
    reset,
    sticks(time: number, points: Contact[], layout: ResolvedInstrument) {
      if (layout.id === 'drumkit') strike(time, points, layout)
    },
    push(frame: VisionFrame, layout: ResolvedInstrument) {
      const time = frame.time
      if (layout.gesture === 'strike') {
        if (layout.id !== 'keys')
          strike(
            time,
            (frame.tracks ?? []).map((t) => contact(t, layout.id)),
            layout,
          )
        return
      }
      const side = spatialFrame(frame, layout.id)
      const tracks = side.tracks ?? []
      prepare(
        layout,
        time,
        tracks.map((t) => t.id),
      )
      const right = side.hands.find((h) => h.handedness === 'Right')
      const left = side.hands.find((h) => h.handedness === 'Left')
      const rightTrack = right && tracks.find((t) => t.hand.landmarks === right.landmarks)
      const selectedFret = fretAt(layout, left?.landmarks[8])
      const owner = active && tracks.find((t) => t.id === active?.hand)
      const crossedSide = owner && owner.hand.landmarks[8].x < 0.5
      if (crossedSide) {
        departing = owner.id
        off(time)
      }
      if (!tracks.some((t) => t.id === departing && t.hand.landmarks[8].x < 0.5))
        departing = undefined
      if (layout.id === 'theremin') {
        const pitchRect = layout.rects.find((r) => r.id === 'pitch')!,
          volumeRect = layout.rects.find((r) => r.id === 'volume')!
        const p = right?.landmarks[8],
          v = tracks.find((t) => t.id !== departing && contains(volumeRect, t.hand.landmarks[8]))
            ?.hand.landmarks[8]
        if (v && contains(volumeRect, v))
          volume = clamp((volumeRect.y1 - v.y) / (volumeRect.y1 - volumeRect.y0))
        events.emitControl({ instrument: 'theremin', param: 'volume', value: volume, time })
        if (p && rightTrack && contains(pitchRect, p)) {
          // The theremin is monophonic. An uninterrupted occupied pitch area
          // must not attack again when a slow camera callback renews a track ID.
          if (active) active.hand = rightTrack.id
          if (!active) {
            const note = degreeToMidi(layout.key, layout.scale, 0)
            active = { note, id: start('theremin', note, time, 0.8), hand: rightTrack.id, time }
          }
          active.time = time
          events.emitBend({
            instrument: 'theremin',
            noteId: active.id,
            // Approach the right antenna for higher pitch. Height gives fine control.
            semitones:
              -12 +
              24 *
                clamp(
                  (0.88 * (p.x - pitchRect.x0)) / (pitchRect.x1 - pitchRect.x0) +
                    (0.12 * (pitchRect.y1 - p.y)) / (pitchRect.y1 - pitchRect.y0),
                ),
            time,
          })
        } else if (active && (right || expired(time, active.time))) off(time)
        return
      }
      if (layout.id === 'sitar' && active) {
        if (!rightTrack || rightTrack.id !== active.hand) {
          if (expired(time, active.time)) off(time)
        } else {
          active.time = time
          const p = right!.landmarks[8]
          if (p.x < 0.5 || p.x > 0.98 || p.y < 0.18 || p.y > 0.94) off(time)
          else if (selectedFret !== undefined) {
            // The audio monitor glides between exact fret pitches.
            const y = left!.landmarks[8].y
            active.fretY ??= y
            const pull = 2 * clamp((y - active.fretY - 0.018) / 0.13)
            const pitch = fretNote(selectedFret) + pull
            events.emitBend({
              instrument: 'sitar',
              noteId: active.id,
              semitones: pitch - active.note,
              time,
            })
          }
        }
      }
      for (const { id, hand } of tracks) {
        const p = hand.landmarks[8],
          sample = { x: p.x, y: p.y, time }
        const step = advance(id, sample)
        if (!step) continue
        const { state, previous } = step
        if (!rightTrack || id !== rightTrack.id || previous.x < 0.5) {
          state.sides.clear()
          continue
        }
        // Crossings are interpolated on the actual visible string. Hysteresis prevents
        // jitter at a line from replaying it. Slow deliberate sweeps work too.
        const crossings: { index: number; ratio: number }[] = []
        for (const [index, line] of layout.lines.entries()) {
          const last =
            state.sides.get(line.id) ??
            (Math.abs(previous.y - line.y) < 0.013 ? 0 : previous.y < line.y ? 1 : -1)
          state.sides.set(line.id, last)
          const down = previous.y < line.y && p.y >= line.y && last === 1
          const up = previous.y > line.y && p.y <= line.y && last === -1
          if (down || up) {
            const ratio = (line.y - previous.y) / (p.y - previous.y)
            const x = previous.x + ratio * (p.x - previous.x)
            if (x >= line.x0 && x < line.x1) {
              crossings.push({ index, ratio })
              state.sides.set(line.id, 0)
            }
          }
          if (p.y < line.y - 0.018) state.sides.set(line.id, 1)
          if (p.y > line.y + 0.018) state.sides.set(line.id, -1)
        }
        crossings.sort((a, b) => a.ratio - b.ratio)
        for (const { index, ratio } of crossings) {
          if (layout.id === 'guitar') {
            const note = layout.lines[index].resolvedNote
            if (note !== undefined) {
              const speed = Math.abs(p.y - previous.y) / (time - previous.time)
              start(
                'guitar',
                note,
                previous.time + ratio * (time - previous.time),
                Math.min(0.92, 0.43 + 0.22 * speed),
              )
            }
          } else if (layout.id === 'sitar') {
            off(time)
            const note = fretNote(selectedFret ?? -1)
            const speed = Math.abs(p.y - previous.y) / (time - previous.time)
            active = {
              id: start('sitar', note, time, Math.min(1, 0.48 + 0.25 * speed)),
              note,
              hand: id,
              time,
              fretY: selectedFret === undefined ? undefined : left?.landmarks[8].y,
            }
          }
        }
      }
    },
  }
}
