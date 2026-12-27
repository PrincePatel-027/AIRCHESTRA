import { bus } from '../contracts/bus'
import {
  DEFAULT_KEY,
  DEFAULT_MIRROR_HANDS,
  DEFAULT_SCALE,
  ENABLED_INSTRUMENTS,
} from '../contracts/constants'
import {
  INSTRUMENTS,
  degreeToMidi,
  mirrorInstrument,
  type InstrumentDef,
  type Line,
} from '../contracts/instruments'
import type { Key, Midi, PlayableInstrumentId, Scale } from '../contracts/types'

export interface ResolvedLine extends Line {
  resolvedNote?: Midi
}

export interface ResolvedInstrument extends Omit<InstrumentDef, 'lines'> {
  key: Key
  scale: Scale
  lines: readonly ResolvedLine[]
}

const nextMidiWithPitchClass = (minimum: number, pitchClass: number): Midi => {
  let midi = minimum
  while (((midi % 12) + 12) % 12 !== pitchClass) midi += 1
  return midi
}

export function guitarVoicing(key: Key, scale: Scale, chordDegree: number): readonly Midi[] {
  const degrees = [0, 2, 4, 7, 9, 11].map((offset) => chordDegree + offset)
  const notes: Midi[] = []
  for (const degree of degrees) {
    const pitchClass = degreeToMidi(key, scale, degree) % 12
    notes.push(nextMidiWithPitchClass(notes.length === 0 ? 40 : notes.at(-1)! + 1, pitchClass))
  }
  return notes
}

export function resolveInstrumentLayout(
  instrument: PlayableInstrumentId,
  key: Key,
  scale: Scale,
  mirrorHands: boolean,
  chordDegree = 0,
): ResolvedInstrument {
  const definition = mirrorHands
    ? mirrorInstrument(INSTRUMENTS[instrument])
    : INSTRUMENTS[instrument]
  const voicing = definition.id === 'guitar' ? guitarVoicing(key, scale, chordDegree) : []
  return {
    ...definition,
    key,
    scale,
    lines: definition.lines.map((line) => ({
      ...line,
      resolvedNote:
        line.note ??
        (line.degree === undefined ? undefined : degreeToMidi(key, scale, line.degree)) ??
        (line.chordTone === undefined ? undefined : voicing[line.chordTone]),
    })),
  }
}

export interface LayoutResolver {
  current(chordDegree?: number): ResolvedInstrument
  stop(): void
}

export function createLayoutResolver(
  initialInstrument: PlayableInstrumentId = ENABLED_INSTRUMENTS[0],
  onChange?: () => void,
): LayoutResolver {
  let instrument = initialInstrument
  let key = DEFAULT_KEY
  let scale = DEFAULT_SCALE
  let mirrorHands = DEFAULT_MIRROR_HANDS
  const stopInstrument = bus.on('instrument:select', (selection) => {
    if (selection.instrument !== instrument) onChange?.()
    instrument = selection.instrument
  })
  const stopTransport = bus.on('transport:state', (transport) => {
    if (key !== transport.key || scale !== transport.scale || mirrorHands !== transport.mirrorHands)
      onChange?.()
    key = transport.key
    scale = transport.scale
    mirrorHands = transport.mirrorHands
  })

  return {
    current: (chordDegree = 0) =>
      resolveInstrumentLayout(instrument, key, scale, mirrorHands, chordDegree),
    stop() {
      stopInstrument()
      stopTransport()
    },
  }
}
