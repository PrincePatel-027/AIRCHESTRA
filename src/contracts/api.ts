// src/contracts/api.ts: the interfaces src/main.ts wires together. Owned by Prince, frozen with the rest of src/contracts/.
import type {
  ControlChange,
  InstrumentId,
  Key,
  NoteCancel,
  NoteEvent,
  NoteOff,
  PitchBend,
  Project,
  Scale,
  Seconds,
  StorageStatus,
  Track,
  TrackNote,
  TransportState,
  VocalClip,
} from './types'

/** Built by L2 on any context it is handed: startSound() builds one on the live AudioContext, and L3's audio
 *  export builds one on an offline context. Every time below is seconds on `context`. */
export interface InstrumentRack {
  readonly context: BaseAudioContext
  /** Master bus after the limiter, already connected to context.destination. L3 taps it for video export. */
  readonly output: AudioNode
  /** Resolves when every listed instrument can play. Cheap to repeat; decoded samples are shared between racks.
   *  The live rack reports progress as sound:status; a rack on an OfflineAudioContext emits nothing.
   *  Failed URL promises are evicted; retry of the same instrument reattempts failed loads without disturbing ready sets. */
  load(instruments: readonly InstrumentId[]): Promise<void>
  noteOn(e: NoteEvent): void // a time already past plays at once
  noteOff(e: NoteOff): void
  cancel(e: NoteCancel): void // fades over GHOST_FADE_MS starting at e.time
  bend(e: PitchBend): void
  control(e: ControlChange): void
  /** Vocal clips: play `buffer` through the master bus from `time` at linear `gain` (0-1). */
  playAudio(buffer: AudioBuffer, time: Seconds, gain: number): void
  dispose(): void
}

/** Implemented by L2 in src/sound/. Builds every node on `ctx` and on no other context. L3 cannot import
 *  src/sound/, so main.ts hands this function to createStudio. */
export type CreateInstruments = (ctx: BaseAudioContext) => Promise<InstrumentRack>

/** Implemented by L3. Transport and track changes emit transport:state / project:changed. */
export interface Studio {
  // Transport
  play(): void // from loop position 0; one count-in bar first when the metronome is on
  stop(): void
  setRecording(on: boolean): void // records live notes into the armed track; while stopped, it also starts play().
  // One recording pass = one undoable take.
  setMetronome(on: boolean): void
  setBpm(bpm: number): void // rescales stored notes (see types.ts note under Project)
  setTimeSig(timeSig: readonly [number, number]): void
  setLoopBars(bars: number): void // 1..MAX_LOOP_BARS
  setKey(key: Key, scale: Scale): void
  setMirrorHands(on: boolean): void // left-handed mirror; stored on the project, emitted in transport:state
  getTransport(): TransportState

  // Tracks
  addTrack(instrument: InstrumentId, name?: string): Track | null // null at MAX_TRACKS
  removeTrack(trackId: string): void
  renameTrack(trackId: string, name: string): void
  setMuted(trackId: string, muted: boolean): void
  setVolume(trackId: string, volume: number): void // 0-1
  armTrack(trackId: string | null): void // one armed track at a time; null disarms
  undoLastTake(trackId: string): void
  quantize(trackId: string, strength: number): void // 0-1 toward QUANTIZE_GRID, always from recordedOffset
  addNotes(trackId: string, notes: TrackNote[]): void // hum and beatbox results; one undoable take
  setClip(trackId: string, clip: VocalClip, rawClip?: VocalClip): void // vocal tracks

  // Projects: IndexedDB, audio Blobs included, autosaved after every change
  getProject(): Project
  getStorageStatus(): StorageStatus // latest status (read on mount); updates via storage:status
  newProject(name: string): void
  loadProject(id: string): Promise<void>
  listProjects(): Promise<{ id: string; name: string; updatedAt: number }[]>
  deleteProject(id: string): Promise<void>

  // Export. The UI turns the returned Blob into a download.
  setExportCanvas(canvas: HTMLCanvasElement): void // mountUI calls it with camera + overlay when available
  exportAudio(loops: number): Promise<Blob> // WAV, 16-bit stereo, SAMPLE_RATE: `loops` cycles of every unmuted track, rendered offline
  exportVideo(loops: number): Promise<Blob> // WebM, recorded live: plays `loops` cycles from position 0 while capturing
  // the export canvas and the live rack's output; reject if no camera canvas or supported WebM
}

/** Implemented by L4. Every recording needs the transport playing: it starts at the next loop start
 *  (from transport:state), lasts one loop cycle, and resolves once processed. Offsets are loop time. */
export interface Voice {
  level(): number // mic level 0-1, RMS of the last 50 ms after the noise gate; poll from rAF
  hum(): Promise<TrackNote[]> // notes snapped to the project key and scale
  beatbox(target: 'drumkit' | 'tabla'): Promise<TrackNote[]> // classes mapped by BEATBOX_MAP, quantized to QUANTIZE_GRID
  recordTake(): Promise<VocalClip> // raw vocal take
  cancel(): void // stops the recording in progress; its promise rejects with an AbortError
  pitchCorrect(clip: VocalClip, strength: number): Promise<VocalClip> // 0-1 toward the project key and scale; returns a new clip
  lyricsAvailable(): Promise<boolean> // false when the optional /api route is unreachable; the UI then hides lyrics
  suggestLyrics(
    clip: VocalClip,
  ): Promise<{ transcript: string; suggestions: string[]; demo: boolean }> // true if either route produced demo data
}
