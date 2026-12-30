import type { DrumHit, Sound } from './drums'

type Voice = 'ge' | 'na' | 'kick' | 'snare' | 'hat_closed'

// Short original, synthetic drum voices. Keep the fundamental audible on
// laptop speakers, and let the rim and metal partials decay independently.
export function drumWave(voice: Voice, rate: number) {
  const duration = { ge: 0.91, na: 0.69, kick: 0.59, snare: 0.39, hat_closed: 0.17 }[voice]
  const out = new Float32Array(Math.round(rate * duration))
  let seed = 71,
    previous = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate,
      a = 2 * Math.PI * t
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const random = seed / 2147483648 - 1
    const noise = (random - previous) * 0.5
    previous = random
    const mode = (hz: number, decay: number) => Math.sin(hz * a) * Math.exp(-decay * t)
    const sweep = (hz: number, drop: number, decay: number) =>
      Math.sin(hz * a + (2 * Math.PI * drop * (1 - Math.exp(-decay * t))) / decay)
    let v = 0
    switch (voice) {
      case 'ge':
        v =
          0.65 * sweep(111, 58, 24) * Math.exp(-6 * t) +
          0.27 * mode(225, 9) +
          0.16 * mode(339, 16) +
          0.13 * mode(503, 35) +
          0.35 * noise * Math.exp(-112 * t)
        break
      case 'na':
        v =
          0.32 * mode(266, 11) +
          0.43 * mode(532, 8) +
          0.21 * mode(800, 14) +
          0.14 * mode(1085, 23) +
          0.33 * noise * Math.exp(-93 * t)
        break
      case 'kick':
        v =
          0.82 * sweep(58, 155, 38) * Math.exp(-8 * t) +
          0.34 * sweep(116, 272, 43) * Math.exp(-13 * t) +
          0.28 * noise * Math.exp(-180 * t)
        break
      case 'snare':
        v =
          0.51 * mode(183, 26) +
          0.32 * mode(328, 39) +
          (noise * 0.42 + random * 0.46) * Math.exp(-17 * t)
        break
      case 'hat_closed':
        v =
          (0.55 * noise +
            0.14 * Math.sign(Math.sin(6181 * a)) * Math.sin(1910 * a) +
            0.12 * Math.sin(8941 * a)) *
          Math.exp(-37 * t)
    }
    out[i] = v * Math.min(1, t * 1200, (duration - t) * 72)
  }
  return out
}

export function drumVoices() {
  const waves = new Map<Voice, AudioBuffer>()
  const active = new Set<AudioBufferSourceNode>()
  function prepare(voice: Voice, ctx: AudioContext) {
    let buffer = waves.get(voice)
    if (!buffer) {
      const wave = drumWave(voice, ctx.sampleRate)
      buffer = ctx.createBuffer(1, wave.length, ctx.sampleRate)
      buffer.getChannelData(0).set(wave)
      waves.set(voice, buffer)
    }
    return buffer
  }
  return {
    warm(sound: Sound, ctx: AudioContext) {
      if (sound === 'tabla') {
        prepare('ge', ctx)
        prepare('na', ctx)
      } else prepare(sound, ctx)
    },
    play(hit: DrumHit, ctx: AudioContext, master: GainNode, tap?: GainNode) {
      const voice = hit.pad.sound === 'tabla' ? (hit.rim ? 'na' : 'ge') : hit.pad.sound
      const src = ctx.createBufferSource(),
        gain = ctx.createGain()
      src.buffer = prepare(voice, ctx)
      gain.gain.value = Math.min(0.5, 0.15 + hit.speed * 0.23)
      src.connect(gain).connect(master)
      if (tap) gain.connect(tap)
      active.add(src)
      src.onended = () => {
        active.delete(src)
        src.disconnect()
        gain.disconnect()
      }
      const t = ctx.currentTime
      src.start(t)
      return t
    },
    stop() {
      for (const src of active) src.stop()
      active.clear()
    },
  }
}
