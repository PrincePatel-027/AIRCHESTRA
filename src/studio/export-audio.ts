import * as Tone from 'tone'
import type { CreateInstruments, InstrumentRack } from '../contracts/api'
import { SAMPLE_RATE } from '../contracts/constants'
import type { Track } from '../contracts/types'
import type { StudioClips } from './clips'
import { createPlayback } from './playback'
import { PLAYBACK_WINDOW_S } from './transport'
import { encodeWav } from './wav'

const EXPORT_TAIL_S = 2
// TECH_SPEC §12.6 L2 rack limit. Above this many attacks, scheduling an entire
// file before time zero can steal even non-overlapping voices before they start.
const OFFLINE_BATCH_LIMIT = 32

async function renderWindows(
  raw: OfflineAudioContext,
  end: number,
  play: (from: number, to: number) => void,
  flushNoteOffs: () => void,
) {
  let from = 0,
    index = 0
  const step = () => {
    const to = Math.min(++index * PLAYBACK_WINDOW_S, end)
    play(from, to)
    from = to
  }
  step()
  // Register each suspension before starting/resuming. The 2 s tail is left alone.
  let pause = from < end ? raw.suspend(from) : undefined
  const result = raw.startRendering()
  while (pause) {
    // A failed render must not leave us waiting forever on an unfulfilled suspension.
    await Promise.race([pause, result])
    step()
    pause = from < end ? raw.suspend(from) : undefined
    if (!pause) flushNoteOffs() // schedule releases in the 2 s tail before rendering resumes
    await raw.resume()
  }
  return result
}

// Tone swaps a process-wide context during offline setup. Never nest two renders.
let rendering = false

interface ExportRequest {
  tracks: Track[]
  loops: number
  loopDuration: number
  clips: StudioClips
  createInstruments: CreateInstruments
}

export async function exportAudio({
  tracks,
  loops,
  loopDuration,
  clips,
  createInstruments,
}: ExportRequest): Promise<Blob> {
  const end = loops * loopDuration
  const frames = Math.ceil((end + EXPORT_TAIL_S) * SAMPLE_RATE)
  if (
    !Number.isSafeInteger(loops) ||
    loops < 1 ||
    !(loopDuration > 0) ||
    frames > (0xffffffff - 36) / 4
  ) {
    throw new RangeError('Invalid WAV export length')
  }
  if (rendering) throw new Error('A WAV export is already running')
  // Snapshot before the first await. Keep each immutable Blob as the live cache key.
  const audible = tracks
    .filter((t) => !t.muted && t.volume > 0)
    .map((t) => ({
      ...t,
      notes: t.notes.filter((n) => n.offset < loopDuration),
      clip: t.clip && t.clip.offset < loopDuration ? t.clip : undefined,
    }))
  const instruments = [...new Set(audible.filter((t) => t.notes.length).map((t) => t.instrument))]
  const hasNotes = audible.some((t) => t.notes.some((n) => n.velocity > 0))
  const windowed = audible.reduce((sum, t) => sum + t.notes.length, 0) * loops > OFFLINE_BATCH_LIMIT
  const duration = frames / SAMPLE_RATE
  const render = async (native: boolean) => {
    let rack: InstrumentRack | undefined
    const prepare = async (ctx: BaseAudioContext) => {
      rack = await createInstruments(ctx)
      await rack.load(instruments)
      return createPlayback({
        project: { current: { tracks: audible } },
        loop: () => ({ loopStart: 0, loopDuration }),
        clips,
        rack,
        notes: rack,
        now: () => ctx.currentTime,
      })
    }
    try {
      if (native) {
        const raw = new OfflineAudioContext({
          numberOfChannels: 2,
          length: frames,
          sampleRate: SAMPLE_RATE,
        })
        const player = await prepare(raw)
        if (windowed) return await renderWindows(raw, end, player.window, player.flushNoteOffs)
        player.window(0, end)
        player.flushNoteOffs()
        return await raw.startRendering()
      }
      const live = Tone.getContext()
      try {
        return await Tone.Offline(
          async (off) => {
            const player = await prepare(off.rawContext)
            player.window(0, end)
            player.flushNoteOffs()
          },
          duration,
          2,
          SAMPLE_RATE,
        )
      } finally {
        // Tone.Offline can exit before its restore step when the callback rejects.
        if (Tone.getContext() !== live) Tone.setContext(live)
      }
    } finally {
      rack?.dispose()
    }
  }
  rendering = true
  try {
    for (const track of audible) {
      if (track.clip && !(await clips.prefetch(track.clip.audio)))
        throw new Error('Cannot decode vocal clip for WAV export')
    }
    async function channels(native: boolean): Promise<[Float32Array, Float32Array]> {
      const result = await render(native)
      const left = result.getChannelData(0),
        right = result.getChannelData(1)
      if (left.length !== frames || right.length !== frames)
        throw new Error('Unexpected offline render length')
      if (hasNotes && !left.some((x) => x !== 0) && !right.some((x) => x !== 0))
        throw new Error('Scheduled notes rendered as silence')
      return [left, right]
    }
    let pcm: [Float32Array, Float32Array]
    try {
      // Tone's wrapped offline context lacks suspend/resume. Use the native
      // fallback directly when its render clock must advance between batches.
      pcm = await channels(windowed)
    } catch (error) {
      if (windowed) throw error
      pcm = await channels(true)
    }
    return encodeWav(pcm, SAMPLE_RATE)
  } finally {
    rendering = false
  }
}
