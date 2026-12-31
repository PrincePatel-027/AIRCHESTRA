import type { Rect } from '../../contracts/instruments'
import type {
  ControlChange,
  HandFrame,
  NoteEvent,
  NoteOff,
  PitchBend,
  PlayableInstrumentId,
} from '../../contracts/types'
import type { ResolvedInstrument } from '../layouts'
import { fretAt } from './playable'
import type { TrialCounts } from './trial'

const STRUM_GAP_SECONDS = 0.15
const DIFFERENCE_EPSILON = 1e-9

type StrumDirection = 'down' | 'up'

export interface LabCheckState {
  guitarChord: string
  guitarChordDegree: number
  guitarStrumDirection?: StrumDirection
  sitarFret: number | 'open'
  sitarBend?: number
  thereminPitch?: number
  thereminVolume: number
}

function contains(rect: Rect, point: { x: number; y: number }) {
  return point.x >= rect.x0 && point.x < rect.x1 && point.y >= rect.y0 && point.y < rect.y1
}

export function createLabChecks() {
  let instrument: PlayableInstrumentId = 'keys'
  let active = false
  let guitarChord = '1'
  let guitarChordDegree = 0
  let guitarStrumDirection: StrumDirection | undefined
  let groupVoicing = ''
  let guitarGroup: number[] = []
  let guitarGroupDirection: StrumDirection | undefined
  let lastGuitarEvent: number | undefined
  let strums = 0
  let chordSets = 0
  let stringsPerStrum: number[] = []
  let sitarFret: number | 'open' = 'open'
  let sitarBend: number | undefined
  let activeSitarId: string | undefined
  let plucks = 0
  let bends = 0
  let activeThereminId: string | undefined
  let thereminBaseNote: number | undefined
  let thereminPitch: number | undefined
  let thereminPitchSeen = false
  let thereminVolume = 0.8
  let thereminVolumeSeen = false
  let noteOns = 0
  let noteOffs = 0
  let pitchChanges = 0
  let volumeChanges = 0

  function finishGuitarGroup() {
    if (!guitarGroup.length) return
    if (guitarGroupDirection) guitarStrumDirection = guitarGroupDirection
    if (active && instrument === 'guitar') {
      strums++
      stringsPerStrum.push(guitarGroup.length)
      if (guitarGroup.length === 6 && groupVoicing) chordSets++
    }
    guitarGroup = []
    guitarGroupDirection = undefined
  }

  function updateGuitarFrame(frame: HandFrame, layout: ResolvedInstrument) {
    if (layout.lineHand === 'any') return
    const chordHandedness = layout.lineHand === 'Right' ? 'Left' : 'Right'
    const point = frame.hands.find((hand) => hand.handedness === chordHandedness)?.landmarks[
      layout.points[0]
    ]
    if (!point) return
    const selected = layout.rects.find((rect) => contains(rect, point))
    if (selected?.degree === undefined) return
    guitarChord = selected.label
    guitarChordDegree = selected.degree
  }

  function updateSitarFrame(frame: HandFrame, layout: ResolvedInstrument) {
    if (layout.lineHand === 'any') return
    const fretHandedness = layout.lineHand === 'Right' ? 'Left' : 'Right'
    const point = frame.hands.find((hand) => hand.handedness === fretHandedness)?.landmarks[
      layout.points[0]
    ]
    sitarFret = fretAt(layout, point) ?? 'open'
  }

  function guitarNote(event: NoteEvent, layout: ResolvedInstrument) {
    const index = layout.lines.findIndex((line) => line.resolvedNote === event.note)
    if (index < 0) return
    const previous = guitarGroup.at(-1)
    if (previous !== undefined && lastGuitarEvent !== undefined) {
      const gap = event.time - lastGuitarEvent
      const direction = index > previous ? 'down' : 'up'
      if (
        gap > STRUM_GAP_SECONDS ||
        gap < 0 ||
        previous === index ||
        (guitarGroupDirection && direction !== guitarGroupDirection)
      )
        finishGuitarGroup()
      else guitarGroupDirection = direction
    }
    const voicing = layout.lines.map((l) => l.resolvedNote).join(',')
    if (!guitarGroup.length) groupVoicing = voicing
    else if (groupVoicing !== voicing) groupVoicing = ''
    lastGuitarEvent = event.time
    guitarGroup.push(index)
    if (guitarGroup.length === layout.lines.length) finishGuitarGroup()
  }

  return {
    select(selected: PlayableInstrumentId, firstChord = '1') {
      instrument = selected
      active = false
      guitarChord = firstChord
      guitarChordDegree = 0
      guitarStrumDirection = undefined
      guitarGroup = []
      guitarGroupDirection = undefined
      lastGuitarEvent = undefined
      sitarFret = 'open'
      sitarBend = undefined
      activeSitarId = undefined
      activeThereminId = undefined
      thereminBaseNote = undefined
      thereminPitch = undefined
      thereminPitchSeen = false
      thereminVolume = 0.8
      thereminVolumeSeen = false
    },
    begin(selected: PlayableInstrumentId) {
      instrument = selected
      active = true
      guitarGroup = []
      guitarGroupDirection = undefined
      lastGuitarEvent = undefined
      strums = 0
      chordSets = 0
      stringsPerStrum = []
      plucks = 0
      bends = 0
      noteOns = 0
      noteOffs = 0
      pitchChanges = 0
      volumeChanges = 0
      thereminPitchSeen = false
      thereminVolumeSeen = false
    },
    end() {
      if (instrument === 'guitar') finishGuitarGroup()
      active = false
    },
    frame(frame: HandFrame, layout: ResolvedInstrument) {
      if (layout.id === 'guitar') updateGuitarFrame(frame, layout)
      if (layout.id === 'sitar') updateSitarFrame(frame, layout)
    },
    noteOn(event: NoteEvent, layout: ResolvedInstrument) {
      if (event.instrument === 'guitar') guitarNote(event, layout)
      if (event.instrument === 'sitar') {
        activeSitarId = event.id
        sitarBend = undefined
        if (active && instrument === 'sitar') plucks++
      }
      if (event.instrument === 'theremin') {
        activeThereminId = event.id
        thereminBaseNote = event.note
        thereminPitch = event.note
        thereminPitchSeen = false
        if (active && instrument === 'theremin') noteOns++
      }
    },
    noteOff(event: NoteOff) {
      if (event.id === activeSitarId) {
        activeSitarId = undefined
        sitarBend = undefined
      }
      if (event.id === activeThereminId) {
        activeThereminId = undefined
        thereminPitch = undefined
        if (active && instrument === 'theremin') noteOffs++
      }
    },
    bend(event: PitchBend) {
      if (event.instrument === 'sitar' && event.noteId === activeSitarId) {
        if (
          active &&
          instrument === 'sitar' &&
          sitarBend !== undefined &&
          Math.abs(event.semitones - sitarBend) > DIFFERENCE_EPSILON
        )
          bends++
        sitarBend = event.semitones
      }
      if (
        event.instrument === 'theremin' &&
        event.noteId === activeThereminId &&
        thereminBaseNote !== undefined
      ) {
        const nextPitch = thereminBaseNote + event.semitones
        if (
          active &&
          instrument === 'theremin' &&
          thereminPitchSeen &&
          thereminPitch !== undefined &&
          Math.abs(nextPitch - thereminPitch) > DIFFERENCE_EPSILON
        )
          pitchChanges++
        thereminPitch = nextPitch
        thereminPitchSeen = true
      }
    },
    control(event: ControlChange) {
      if (event.instrument !== 'theremin' || event.param !== 'volume') return
      if (
        active &&
        instrument === 'theremin' &&
        thereminVolumeSeen &&
        Math.abs(event.value - thereminVolume) > DIFFERENCE_EPSILON
      )
        volumeChanges++
      thereminVolume = event.value
      thereminVolumeSeen = true
    },
    counts(): TrialCounts {
      if (instrument === 'guitar')
        return { strums, chordSets, stringsPerStrum: [...stringsPerStrum] }
      if (instrument === 'sitar') return { plucks, bends }
      if (instrument === 'theremin') return { noteOns, noteOffs, pitchChanges, volumeChanges }
      return {}
    },
    state(): LabCheckState {
      return {
        guitarChord,
        guitarChordDegree,
        guitarStrumDirection,
        sitarFret,
        sitarBend,
        thereminPitch,
        thereminVolume,
      }
    },
    stateLine() {
      if (instrument === 'guitar')
        return `Chord ${guitarChord} · last strum ${guitarStrumDirection ?? '—'}`
      if (instrument === 'sitar')
        return `Fret ${sitarFret === 'open' ? 'open' : sitarFret + 1} · bend ${sitarBend === undefined ? '—' : sitarBend.toFixed(2) + ' st'}`
      if (instrument === 'theremin')
        return `Pitch ${thereminPitch === undefined ? '—' : thereminPitch.toFixed(2) + ' MIDI'} · volume ${thereminVolume.toFixed(2)}`
      return ''
    },
  }
}
