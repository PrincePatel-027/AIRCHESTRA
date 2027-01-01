export interface StudioClips {
  /** The decoded buffer when it is ready, else undefined. Never waits. */
  peek(blob: Blob): AudioBuffer | undefined
  /** Decodes once per Blob and caches it. Resolves undefined, after a console error, if decoding fails. */
  prefetch(blob: Blob): Promise<AudioBuffer | undefined>
}

/** TECH_SPEC 9.3: each VocalClip.audio is decoded once with the live context and cached by Blob,
 *  for playback (and later both exports). */
export function createClips(ctx: Pick<BaseAudioContext, 'decodeAudioData'>): StudioClips {
  const ready = new WeakMap<Blob, AudioBuffer>()
  const pending = new WeakMap<Blob, Promise<AudioBuffer | undefined>>()

  return {
    peek: (blob) => ready.get(blob),

    prefetch(blob) {
      const cached = ready.get(blob)
      if (cached) return Promise.resolve(cached)
      const inFlight = pending.get(blob)
      if (inFlight) return inFlight
      const decoding = blob
        .arrayBuffer()
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => {
          ready.set(blob, buffer)
          return buffer
        })
        .catch((error: unknown) => {
          console.error('studio: a vocal clip could not be decoded', error)
          return undefined
        })
        .finally(() => pending.delete(blob))
      pending.set(blob, decoding)
      return decoding
    },
  }
}
