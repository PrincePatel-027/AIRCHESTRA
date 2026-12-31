// The dev page's pure parts: key map, two-bar score and the offline cancel check (TASKS L2 done-when).
import { describe, expect, it, vi } from 'vitest'
import { GHOST_FADE_MS } from '../contracts/constants'
import type { InstrumentId } from '../contracts/types'
import {
  CANCEL_CHECK,
  DEV_INSTRUMENTS,
  LETTERS,
  analyseCancel,
  VOCAL_CLIP,
  VOCAL_KEY,
  devNotes,
  renderWhenLoaded,
  twoBarScore,
  vocalTestClip,
} from './dev-score'

describe('vocalTestClip', () => {
  it('is one second, sounds, stays under its peak and starts and ends at zero (no click)', () => {
    const clip = vocalTestClip(48000)
    expect(clip).toHaveLength(48000)
    let peak = 0
    for (const x of clip) peak = Math.max(peak, Math.abs(x))
    expect(peak).toBeGreaterThan(VOCAL_CLIP.peak / 2)
    expect(peak).toBeLessThanOrEqual(VOCAL_CLIP.peak)
    expect(clip[0]).toBe(0)
    expect(Math.abs(clip[clip.length - 1])).toBeLessThan(1e-6)
    // Inside the fades no step between samples is larger than in the steady part.
    const step = (from: number, to: number) => {
      let s = 0
      for (let i = from + 1; i < to; i++) s = Math.max(s, Math.abs(clip[i] - clip[i - 1]))
      return s
    }
    expect(step(0, 960)).toBeLessThanOrEqual(step(960, 47040) * 1.05)
  })

  it('its key is free: not one of the note letters', () => {
    expect(LETTERS.includes(VOCAL_KEY)).toBe(false)
  })
})

describe('renderWhenLoaded: the offline render needs every requested instrument', () => {
  function setup(failing: InstrumentId[]) {
    const rendered = { kind: 'buffer' } as unknown as AudioBuffer
    const ctx = { startRendering: vi.fn(async () => rendered) }
    const rack = {
      load: vi.fn(async ([id]: InstrumentId[]) => {
        if (failing.includes(id)) throw new Error(`${id}: sample not found`)
      }),
      dispose: vi.fn(),
    }
    return { rendered, ctx, rack, build: vi.fn() }
  }

  it('one failed load aborts: nothing is scheduled or rendered, the error names it, the rack is disposed', async () => {
    const { ctx, rack, build } = setup(['sitar'])
    await expect(renderWhenLoaded(ctx, rack, DEV_INSTRUMENTS, build)).rejects.toThrow(
      'render aborted, not loaded: sitar (Error: sitar: sample not found)',
    )
    expect(rack.load).toHaveBeenCalledTimes(DEV_INSTRUMENTS.length)
    expect(build).not.toHaveBeenCalled()
    expect(ctx.startRendering).not.toHaveBeenCalled()
    expect(rack.dispose).toHaveBeenCalledTimes(1)
  })

  it('all loaded: schedules once, then renders and returns the buffer', async () => {
    const { rendered, ctx, rack, build } = setup([])
    await expect(renderWhenLoaded(ctx, rack, DEV_INSTRUMENTS, build)).resolves.toBe(rendered)
    expect(build).toHaveBeenCalledWith(rack)
    expect(build.mock.invocationCallOrder[0]).toBeLessThan(
      ctx.startRendering.mock.invocationCallOrder[0],
    )
    expect(rack.dispose).toHaveBeenCalledTimes(1)
  })
})

describe('devNotes', () => {
  it('maps the exact fixed notes of tabla and drumkit, and the scale degrees of the pitched sets', () => {
    expect(devNotes('tabla')).toEqual([63, 64, 62, 61, 60, 65])
    expect(devNotes('drumkit')).toEqual([49, 46, 42, 38, 36, 48, 45, 43])
    expect(devNotes('keys')).toEqual([60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84])
    expect(devNotes('sitar')[0]).toBe(48)
    expect(devNotes('sitar').at(-1)).toBe(72)
    expect(devNotes('theremin')).toEqual([60])
  })

  it('every instrument fits on the letter keys', () => {
    for (const id of DEV_INSTRUMENTS)
      expect(devNotes(id).length).toBeLessThanOrEqual(LETTERS.length)
  })
})

describe('twoBarScore', () => {
  it('plays all six instruments inside two bars, every note ending before the end', () => {
    const { notes, end } = twoBarScore(96, 0.1)
    expect(end).toBeCloseTo(0.1 + 8 * 0.625)
    expect(new Set(notes.map((n) => n.instrument))).toEqual(new Set(DEV_INSTRUMENTS))
    for (const n of notes) {
      expect(n.time).toBeGreaterThanOrEqual(0.1)
      expect(n.time + n.duration).toBeLessThanOrEqual(end + 1e-9)
      for (const b of n.bends ?? []) expect(b.at).toBeLessThan(n.duration)
    }
  })

  it('mixes soft and hard hits', () => {
    const v = twoBarScore(96).notes.map((n) => n.velocity)
    expect(Math.min(...v)).toBeLessThan(0.35)
    expect(Math.max(...v)).toBeGreaterThanOrEqual(0.7)
  })
})

describe('analyseCancel', () => {
  const rate = 48000
  /** A 37 Hz sine (not at a zero crossing at the cancel) from the faded note's start, faded over GHOST_FADE_MS
   *  from its cancel, or cut there. */
  function signal(opts: { silentSounds?: boolean; cut?: boolean; lag?: number } = {}) {
    const x = new Float32Array(CANCEL_CHECK.length * rate)
    const { silent, faded } = CANCEL_CHECK
    const fade = GHOST_FADE_MS / 1000
    for (let i = 0; i < x.length; i++) {
      const t = i / rate - (opts.lag ?? 0)
      const s = Math.sin(2 * Math.PI * 37 * t) * 0.5
      if (opts.silentSounds && t >= silent.time && t < silent.time + 0.1) x[i] = s
      if (t < faded.time || t >= faded.cancel + fade) continue
      const g = t < faded.cancel ? 1 : opts.cut ? 0 : 1 - (t - faded.cancel) / fade
      x[i] += s * g
    }
    return x
  }

  it('a clean render: nothing at the start-cancelled note, silence after the fade, no step larger than the note', () => {
    const c = analyseCancel(signal(), rate)
    expect(c.silentPeak).toBe(0)
    expect(c.sounded).toBe(true)
    expect(c.afterFadePeak).toBe(0)
    expect(c.click).toBe(false)
  })

  it('measures the limiter look-ahead lag and shifts its windows by it', () => {
    const c = analyseCancel(signal({ lag: 0.006 }), rate)
    expect(c.delay).toBeCloseTo(0.006, 4)
    expect(c.afterFadePeak).toBe(0)
    expect(c.click).toBe(false)
    expect(analyseCancel(signal({ lag: 0.006, cut: true }), rate).click).toBe(true)
  })

  it('sees a note that sounded although cancelled at its start', () => {
    expect(analyseCancel(signal({ silentSounds: true }), rate).silentPeak).toBeGreaterThan(0.1)
  })

  it('sees a cut (click) as a fade step larger than the note steps', () => {
    expect(analyseCancel(signal({ cut: true }), rate).click).toBe(true)
  })
})
