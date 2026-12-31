// TECH_SPEC §7.5. Encode one period, then reuse its bytes for every repeat.
// Exporting an exact loop leaves no blank space at the join.
export function encodeWav(channels: readonly Float32Array[], rate: number, cycles = 1): Blob {
  const count = channels.length
  const frames = channels[0]?.length
  if (
    (count !== 1 && count !== 2) ||
    !frames ||
    channels.some((ch) => ch.length !== frames) ||
    !Number.isSafeInteger(cycles) ||
    cycles < 1 ||
    cycles > 8 ||
    !Number.isSafeInteger(rate) ||
    rate <= 0 ||
    rate > 0xffffffff / (count * 2)
  )
    throw new Error('Invalid audio format')
  const stride = count * 2
  const bytes = frames * stride * cycles
  if (bytes > 0xffffffff - 36) throw new Error('Recording too long for a WAV file')
  const header = new DataView(new ArrayBuffer(44))
  const tag = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) header.setUint8(at + i, text.charCodeAt(i))
  }
  tag(0, 'RIFF')
  header.setUint32(4, 36 + bytes, true)
  tag(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, count, true)
  header.setUint32(24, rate, true)
  header.setUint32(28, rate * stride, true)
  header.setUint16(32, stride, true)
  header.setUint16(34, 16, true)
  tag(36, 'data')
  header.setUint32(40, bytes, true)
  const pcm = new DataView(new ArrayBuffer(frames * stride))
  let offset = 0
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < count; ch++) {
      const sample = channels[ch][i]
      if (!Number.isFinite(sample)) throw new Error('Invalid audio sample')
      const x = Math.max(-1, Math.min(1, sample))
      pcm.setInt16(offset, Math.round(x * (x < 0 ? 32768 : 32767)), true)
      offset += 2
    }
  }
  const cycle = new Blob([pcm])
  return new Blob([header, ...Array<Blob>(cycles).fill(cycle)], { type: 'audio/wav' })
}

// Air Stage has a mono synth bus. Match both speaker channels and reduce
// the entire mix uniformly only when overlapping voices exceed full scale.
export function stageWav(mix: Float32Array, rate: number, cycles: number, gain: number) {
  let peak = 0
  for (let i = 0; i < mix.length; i++) peak = Math.max(peak, Math.abs(mix[i]))
  if (!peak || !Number.isFinite(peak)) throw new Error('No usable samples')
  const scale = Math.min(gain, 1 / peak)
  for (let i = 0; i < mix.length; i++) mix[i] *= scale
  return encodeWav([mix, mix], rate, cycles)
}
