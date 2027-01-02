import { bus } from '../contracts/bus'
import { MAX_TRACKS } from '../contracts/constants'
import type { InstrumentId, Project, Track } from '../contracts/types'

export interface StudioTracks {
  add(instrument: InstrumentId, name?: string): Track | null
  remove(trackId: string): void
  rename(trackId: string, name: string): void
  setMuted(trackId: string, muted: boolean): void
  setVolume(trackId: string, volume: number): void
  arm(trackId: string | null): void
  armed(): Track | undefined // for the recorder (TASKS L3.3)
  get(trackId: string): Track // throws for an unknown id
  /** Replaces one track and emits project:changed once. Returns false, emitting nothing, when the
   *  track no longer exists, so a live event for a removed track is dropped instead of thrown. */
  edit(trackId: string, change: (track: Track) => Track): boolean
}

export function createTracks(options: {
  project: { current: Project }
  newId: () => string
}): StudioTracks {
  const { project, newId } = options
  let armedId: string | null = null

  const find = (trackId: string): Track => {
    const track = project.current.tracks.find((t) => t.id === trackId)
    if (!track) throw new Error(`studio: no track with id ${trackId}`)
    return track
  }
  const commit = (tracks: Track[]) => {
    project.current = { ...project.current, tracks }
    bus.emit('project:changed', project.current)
  }
  const change = (trackId: string, patch: Partial<Pick<Track, 'name' | 'muted' | 'volume'>>) => {
    find(trackId)
    commit(project.current.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)))
  }

  return {
    add(instrument, name) {
      if (project.current.tracks.length >= MAX_TRACKS) return null
      const track: Track = {
        id: newId(),
        name: name ?? instrument,
        instrument,
        notes: [],
        quantize: 0,
        muted: false,
        volume: 1,
      }
      commit([...project.current.tracks, track])
      return track
    },

    remove(trackId) {
      find(trackId)
      if (armedId === trackId) armedId = null
      commit(project.current.tracks.filter((t) => t.id !== trackId))
    },

    rename(trackId, name) {
      change(trackId, { name })
    },

    setMuted(trackId, muted) {
      change(trackId, { muted })
    },

    setVolume(trackId, volume) {
      if (!Number.isFinite(volume) || volume < 0 || volume > 1) {
        throw new RangeError(`studio: volume must be 0-1, got ${volume}`)
      }
      change(trackId, { volume })
    },

    arm(trackId) {
      if (trackId !== null) find(trackId)
      armedId = trackId // the previous one is disarmed; Project has no armed field to emit
    },

    armed() {
      return project.current.tracks.find((t) => t.id === armedId)
    },

    get: find,

    edit(trackId, change) {
      if (!project.current.tracks.some((t) => t.id === trackId)) return false
      commit(project.current.tracks.map((t) => (t.id === trackId ? change(t) : t)))
      return true
    },
  }
}
