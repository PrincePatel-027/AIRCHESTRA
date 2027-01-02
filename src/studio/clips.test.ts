import { afterEach, describe, expect, it, vi } from 'vitest'

import { createClips } from './clips'

afterEach(() => {
  vi.restoreAllMocks()
})

function makeDecoder() {
  const decoded: ArrayBuffer[] = []
  const decode = vi.fn(async (data: ArrayBuffer) => {
    decoded.push(data)
    return { duration: data.byteLength } as unknown as AudioBuffer
  })
  return { decode, decoded }
}

describe('clips', () => {
  it('decodes a blob once, whatever the number of callers, and then serves it from the cache', async () => {
    const { decode } = makeDecoder()
    const clips = createClips({ decodeAudioData: decode })
    const blob = new Blob([new Uint8Array(8)], { type: 'audio/wav' })

    expect(clips.peek(blob)).toBeUndefined()
    const [first, second] = await Promise.all([clips.prefetch(blob), clips.prefetch(blob)])
    const third = await clips.prefetch(blob)

    expect(decode).toHaveBeenCalledTimes(1)
    expect(first).toBe(second)
    expect(third).toBe(first)
    expect(clips.peek(blob)).toBe(first)
    expect(first?.duration).toBe(8)
  })

  it('caches by Blob, so two different blobs are two decodes', async () => {
    const { decode } = makeDecoder()
    const clips = createClips({ decodeAudioData: decode })
    const a = new Blob([new Uint8Array(4)])
    const b = new Blob([new Uint8Array(6)])

    await clips.prefetch(a)
    await clips.prefetch(b)

    expect(decode).toHaveBeenCalledTimes(2)
    expect(clips.peek(a)?.duration).toBe(4)
    expect(clips.peek(b)?.duration).toBe(6)
  })

  it('reports a failed decode on the console, caches nothing and tries again next time', async () => {
    const error = new Error('bad audio')
    const decode = vi
      .fn<(data: ArrayBuffer) => Promise<AudioBuffer>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValue({ duration: 3 } as unknown as AudioBuffer)
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const clips = createClips({ decodeAudioData: decode })
    const blob = new Blob([new Uint8Array(3)])

    await expect(clips.prefetch(blob)).resolves.toBeUndefined()
    expect(log).toHaveBeenCalledWith('studio: a vocal clip could not be decoded', error)
    expect(clips.peek(blob)).toBeUndefined()

    await expect(clips.prefetch(blob)).resolves.toMatchObject({ duration: 3 })
    expect(decode).toHaveBeenCalledTimes(2)
  })
})
