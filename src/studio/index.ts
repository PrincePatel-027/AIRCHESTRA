import * as Tone from 'tone'

import {
  DEFAULT_BPM,
  DEFAULT_KEY,
  DEFAULT_LOOP_BARS,
  DEFAULT_MIRROR_HANDS,
  DEFAULT_SCALE,
  DEFAULT_TIME_SIG,
} from '../contracts/constants'
import type { CreateInstruments, InstrumentRack, Studio } from '../contracts/api'
import type { Project, StorageStatus } from '../contracts/types'
import { createClips } from './clips'
import { exportAudio } from './export-audio'
import { createPlayback } from './playback'
import { quantizeNotes } from './quantize'
import { createRecorder } from './recorder'
import { createTracks } from './tracks'
import { createTransport, type TransportClock } from './transport'
import { createUndo } from './undo'

export function createStudio(
  ctx: AudioContext,
  sound: { rack: InstrumentRack; createInstruments: CreateInstruments },
): Studio {
  // In memory only until TASKS L3.6 (storage, newProject, restore).
  const project: { current: Project } = {
    current: {
      id: 'l0-stub',
      name: 'Airchestra',
      bpm: DEFAULT_BPM,
      key: DEFAULT_KEY,
      scale: DEFAULT_SCALE,
      timeSig: DEFAULT_TIME_SIG,
      loopBars: DEFAULT_LOOP_BARS,
      mirrorHands: DEFAULT_MIRROR_HANDS,
      tracks: [],
      createdAt: 0,
      updatedAt: 0,
    },
  }
  const storageStatus: StorageStatus = { state: 'memory' }
  // Captured once, after main.ts called Tone.setContext(ctx) (TECH_SPEC 7.1).
  const clock: TransportClock = Tone.getTransport()
  const transport = createTransport({ ctx, clock, project })
  const tracks = createTracks({ project, newId: () => crypto.randomUUID() })
  const undo = createUndo()
  const recorder = createRecorder({ tracks, loop: () => transport.getState(), undo })
  const clips = createClips(ctx)
  const playback = createPlayback({
    project,
    loop: () => transport.getState(),
    clips,
    rack: sound.rack,
    now: () => ctx.currentTime,
  })
  transport.listen({
    window: (from, to) => playback.window(from, to),
    reanchored: (from, to) => playback.reanchor(from, to),
    stopped: () => playback.stopAll(),
    recording: (on) => (on ? recorder.start() : recorder.finish()),
    // play() while playing goes back to position 0: loop notes already sent stop, and while
    // recording the pass so far is one take and a new one starts
    restarted: () => {
      playback.stopAll()
      if (!transport.getState().recording) return
      recorder.finish()
      recorder.start()
    },
  })

  return {
    play: () => transport.play(),
    stop: () => transport.stop(),
    setRecording: (on) => transport.setRecording(on),
    setMetronome: (on) => transport.setMetronome(on),
    setBpm: (bpm) => transport.setBpm(bpm),
    setTimeSig: (timeSig) => transport.setTimeSig(timeSig),
    setLoopBars: (bars) => transport.setLoopBars(bars),
    setKey: (key, scale) => transport.setKey(key, scale),
    setMirrorHands: (on) => transport.setMirrorHands(on),
    getTransport: () => transport.getState(),
    addTrack: (instrument, name) => tracks.add(instrument, name),
    removeTrack: (trackId) => {
      tracks.remove(trackId)
      undo.clear(trackId)
      playback.silence(trackId)
    },
    renameTrack: (trackId, name) => tracks.rename(trackId, name),
    setMuted: (trackId, muted) => {
      tracks.setMuted(trackId, muted)
      if (muted) playback.silence(trackId) // notes already sent stop now, not after they play
    },
    setVolume: (trackId, volume) => tracks.setVolume(trackId, volume),
    armTrack: (trackId) => tracks.arm(trackId),
    undoLastTake(trackId) {
      tracks.get(trackId)
      const ids = undo.pop(trackId)
      if (!ids) return
      const removed = new Set(ids)
      tracks.edit(trackId, (track) => ({
        ...track,
        notes: track.notes.filter((note) => !removed.has(note.id)),
      }))
    },
    quantize(trackId, strength) {
      tracks.get(trackId)
      const { bpm, loopDuration } = transport.getState()
      tracks.edit(trackId, (track) => quantizeNotes(track, strength, bpm, loopDuration))
    },
    addNotes(trackId, notes) {
      const track = tracks.get(trackId)
      if (track.instrument === 'vocal')
        throw new Error('studio: a vocal track holds a clip, not notes')
      const ids = notes.map((note) => note.id)
      const known = new Set(track.notes.map((note) => note.id))
      if (new Set(ids).size !== ids.length || ids.some((id) => known.has(id))) {
        throw new Error('studio: addNotes needs note ids that are unique on the track')
      }
      if (notes.length === 0) return
      // Copied down to each bend, so the caller keeps no handle on stored notes.
      const copies = notes.map((n) =>
        n.bends ? { ...n, bends: n.bends.map((b) => ({ ...b })) } : { ...n },
      )
      tracks.edit(trackId, (t) => ({ ...t, notes: [...t.notes, ...copies] }))
      undo.push(trackId, ids) // one addNotes call is one take
    },
    setClip(trackId, clip, rawClip) {
      if (tracks.get(trackId).instrument !== 'vocal')
        throw new Error('studio: only a vocal track holds a clip')
      tracks.edit(trackId, (track) => ({ ...track, clip, rawClip: rawClip ?? track.rawClip }))
      void clips.prefetch(clip.audio) // decode now, so the next loop cycle can play it
    },
    getProject: () => project.current,
    getStorageStatus: () => storageStatus,
    newProject() {},
    loadProject: async () => undefined,
    listProjects: async () => [],
    deleteProject: async () => undefined,
    setExportCanvas() {},
    exportAudio: (loops) =>
      exportAudio({
        tracks: project.current.tracks,
        loops,
        loopDuration: transport.getState().loopDuration,
        clips,
        createInstruments: sound.createInstruments,
      }),
    exportVideo: async () => new Blob([], { type: 'video/webm' }),
  }
}
