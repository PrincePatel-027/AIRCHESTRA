// vocal clips through rack.playAudio (TASKS L2.4, CONTRACTS InstrumentRack.playAudio).
import { describe, expect, it, vi } from 'vitest'
import { FakeContext } from './fake-audio.test-helper'

const live = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('tone', () => ({ getContext: () => ({ rawContext: live.ctx }) }))

const { buildRack } = await import('./rack')

async function rack() {
  const ctx = new FakeContext()
  live.ctx = ctx
  const r = await buildRack(ctx.asAudio())
  return { ctx, r, base: ctx.nodes.length, master: ctx.nodes[2] }
}

describe('playAudio', () => {
  it('plays the buffer through a gain into the master bus from the given time', async () => {
    const { ctx, r, base, master } = await rack()
    const buffer = {} as AudioBuffer
    r.playAudio(buffer, 2.5, 0.6)
    const [source, level] = ctx.nodes.slice(base)
    expect(source.kind).toBe('source')
    expect(source.buffer).toBe(buffer)
    expect(source.connect).toHaveBeenCalledWith(level)
    expect(level.gain.value).toBe(0.6)
    expect(level.connect).toHaveBeenCalledWith(master)
    expect(source.start).toHaveBeenCalledWith(2.5)
  })

  it('a time already past starts at once, and the gain is clamped to 0-1', async () => {
    const { ctx, r, base } = await rack()
    ctx.currentTime = 4
    r.playAudio({} as AudioBuffer, 3, 1.7)
    r.playAudio({} as AudioBuffer, 5, -1)
    const [a, aGain, b, bGain] = ctx.nodes.slice(base)
    expect(a.start).toHaveBeenCalledWith(4)
    expect(aGain.gain.value).toBe(1)
    expect(b.start).toHaveBeenCalledWith(5)
    expect(bGain.gain.value).toBe(0)
  })

  it('disconnects its nodes when the clip ends', async () => {
    const { ctx, r, base } = await rack()
    r.playAudio({} as AudioBuffer, 1, 1)
    const [source, level] = ctx.nodes.slice(base)
    source.onended?.()
    expect(source.disconnect).toHaveBeenCalled()
    expect(level.disconnect).toHaveBeenCalled()
  })
})
