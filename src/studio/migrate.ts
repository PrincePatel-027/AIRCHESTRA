import { MAX_LOOP_BARS, MAX_TRACKS } from '../contracts/constants'
import { INSTRUMENTS, KEY_PITCH_CLASS, SCALE_INTERVALS } from '../contracts/instruments'
import type { Project, Track, TrackNote, VocalClip } from '../contracts/types'

// v1 predates Project.mirrorHands (DECISIONS, left-handed mirror).
export const STORAGE_SCHEMA_VERSION = 2
export class MigrationError extends Error {
  readonly projectName: string
  constructor(name: string) {
    super('Incompatible project record')
    this.projectName = name
  }
}
const unit = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1
const positive = (x: number) => Number.isInteger(x) && x > 0
const time = (x: number) => Number.isFinite(x) && x >= 0
function validNote(n: TrackNote) {
  return (
    !!n &&
    typeof n.id === 'string' &&
    Number.isFinite(n.note) &&
    unit(n.velocity) &&
    time(n.offset) &&
    time(n.recordedOffset) &&
    (n.duration === undefined || time(n.duration)) &&
    (n.bends === undefined ||
      (Array.isArray(n.bends) &&
        n.bends.every((b) => b && time(b.at) && Number.isFinite(b.semitones))))
  )
}
function validClip(c: VocalClip | undefined) {
  return c === undefined || (c && c.audio instanceof Blob && time(c.offset) && time(c.duration))
}
function validTrack(t: Track) {
  return (
    !!t &&
    typeof t.name === 'string' &&
    typeof t.id === 'string' &&
    typeof t.muted === 'boolean' &&
    unit(t.volume) &&
    unit(t.quantize) &&
    (t.instrument === 'vocal' || Object.hasOwn(INSTRUMENTS, t.instrument)) &&
    Array.isArray(t.notes) &&
    t.notes.every(validNote) &&
    new Set(t.notes.map((n) => n.id)).size === t.notes.length &&
    validClip(t.clip) &&
    validClip(t.rawClip)
  )
}

export function migrate(record: unknown, id: string): Project {
  const stored = record as { v?: number; project?: Project } | null
  const p = stored?.project
  const invalid = new MigrationError(typeof p?.name === 'string' ? p.name : '')
  if (
    !p ||
    p.id !== id ||
    typeof p.name !== 'string' ||
    (stored?.v !== 1 && stored?.v !== STORAGE_SCHEMA_VERSION)
  )
    throw invalid
  const mirrorHands = stored.v === 1 && p.mirrorHands === undefined ? false : p.mirrorHands
  if (
    typeof mirrorHands !== 'boolean' ||
    !Number.isFinite(p.bpm) ||
    p.bpm <= 0 ||
    !Object.hasOwn(KEY_PITCH_CLASS, p.key) ||
    !Object.hasOwn(SCALE_INTERVALS, p.scale) ||
    !Array.isArray(p.timeSig) ||
    p.timeSig.length !== 2 ||
    !p.timeSig.every(positive) ||
    !positive(p.loopBars) ||
    p.loopBars > MAX_LOOP_BARS ||
    !time(p.createdAt) ||
    !time(p.updatedAt) ||
    !Array.isArray(p.tracks) ||
    p.tracks.length > MAX_TRACKS ||
    !p.tracks.every(validTrack) ||
    new Set(p.tracks.map((t) => t.id)).size !== p.tracks.length
  )
    throw invalid
  return { ...p, mirrorHands }
}
