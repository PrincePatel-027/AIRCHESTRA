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
import { createTracks } from './tracks'
import { createTransport, type TransportClock } from './transport'

export function createStudio(
  ctx: AudioContext,
  sound: { rack: InstrumentRack; createInstruments: CreateInstruments },
): Studio {
  void sound // L3.4-L3.8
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

  return {
    play: () => transport.play(),
    stop: () => transport.stop(),
    setRecording() {},
    setMetronome: (on) => transport.setMetronome(on),
    setBpm: (bpm) => transport.setBpm(bpm),
    setTimeSig: (timeSig) => transport.setTimeSig(timeSig),
    setLoopBars: (bars) => transport.setLoopBars(bars),
    setKey: (key, scale) => transport.setKey(key, scale),
    setMirrorHands: (on) => transport.setMirrorHands(on),
    getTransport: () => transport.getState(),
    addTrack: (instrument, name) => tracks.add(instrument, name),
    removeTrack: (trackId) => tracks.remove(trackId),
    renameTrack: (trackId, name) => tracks.rename(trackId, name),
    setMuted: (trackId, muted) => tracks.setMuted(trackId, muted),
    setVolume: (trackId, volume) => tracks.setVolume(trackId, volume),
    armTrack: (trackId) => tracks.arm(trackId),
    undoLastTake() {},
    quantize() {},
    addNotes() {},
    setClip() {},
    getProject: () => project.current,
    getStorageStatus: () => storageStatus,
    newProject() {},
    loadProject: async () => undefined,
    listProjects: async () => [],
    deleteProject: async () => undefined,
    setExportCanvas() {},
    exportAudio: async () => new Blob([], { type: 'audio/wav' }),
    exportVideo: async () => new Blob([], { type: 'video/webm' }),
  }
}
