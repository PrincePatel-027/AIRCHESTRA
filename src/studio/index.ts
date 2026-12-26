// L0 stub, replaced by L3
import {
  DEFAULT_BPM,
  DEFAULT_KEY,
  DEFAULT_LOOP_BARS,
  DEFAULT_MIRROR_HANDS,
  DEFAULT_SCALE,
  DEFAULT_TIME_SIG,
} from '../contracts/constants'
import type { CreateInstruments, InstrumentRack, Studio } from '../contracts/api'
import type { Project, StorageStatus, TransportState } from '../contracts/types'

export function createStudio(
  ctx: AudioContext,
  sound: { rack: InstrumentRack; createInstruments: CreateInstruments },
): Studio {
  void sound
  const loopDuration =
    DEFAULT_LOOP_BARS * DEFAULT_TIME_SIG[0] * (4 / DEFAULT_TIME_SIG[1]) * (60 / DEFAULT_BPM)
  const transport: TransportState = {
    playing: false,
    recording: false,
    bpm: DEFAULT_BPM,
    timeSig: DEFAULT_TIME_SIG,
    loopBars: DEFAULT_LOOP_BARS,
    key: DEFAULT_KEY,
    scale: DEFAULT_SCALE,
    mirrorHands: DEFAULT_MIRROR_HANDS,
    loopStart: ctx.currentTime,
    loopDuration,
  }
  const project: Project = {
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
  }
  const storageStatus: StorageStatus = { state: 'memory' }

  return {
    play() {},
    stop() {},
    setRecording() {},
    setMetronome() {},
    setBpm() {},
    setTimeSig() {},
    setLoopBars() {},
    setKey() {},
    setMirrorHands() {},
    getTransport: () => transport,
    addTrack: () => null,
    removeTrack() {},
    renameTrack() {},
    setMuted() {},
    setVolume() {},
    armTrack() {},
    undoLastTake() {},
    quantize() {},
    addNotes() {},
    setClip() {},
    getProject: () => project,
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
