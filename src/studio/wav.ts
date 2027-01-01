// TECH_SPEC §7.5. RIFF and PCM fields are little-endian.
export function encodeWav(
  channels: [Float32Array] | [Float32Array, Float32Array],
  rate: number,
): Blob {
  const frames = channels[0].length
  const stride = 2 * channels.length
  const bytes = frames * stride
  if (channels.some((c) => c.length !== frames) || bytes > 0xffffffff - 36)
    throw new RangeError('Invalid WAV channel length')
  const data = new DataView(new ArrayBuffer(44 + bytes))
  function label(at: number, text: string) {
    for (let i = 0; i < text.length; i++) data.setUint8(at + i, text.charCodeAt(i))
  }
  label(0, 'RIFF')
  data.setUint32(4, 36 + bytes, true)
  label(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, channels.length, true)
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * stride, true)
  data.setUint16(32, stride, true)
  data.setUint16(34, 16, true)
  label(36, 'data')
  data.setUint32(40, bytes, true)
  let pos = 44
  for (let i = 0; i < frames; i++) {
    for (const channel of channels) {
      const s = Math.min(1, Math.max(-1, channel[i]))
      data.setInt16(pos, Math.round(s * (s < 0 ? 32768 : 32767)), true)
      pos += 2
    }
  }
  return new Blob([data.buffer], { type: 'audio/wav' })
}
