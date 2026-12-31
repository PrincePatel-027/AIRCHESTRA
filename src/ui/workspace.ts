import markup from './studio.html?raw'
import '../styles/studio.css'
import type { Studio } from '../contracts/api'
import type { InstrumentId } from '../contracts/types'

const root = document.getElementById('app')!
root.innerHTML = markup
const $ = (id: string) => document.getElementById(id)!
const theme = $('theme')
$('scale').innerHTML = Array.from({ length: 8 }, (_, i) => '<span>0' + (i + 1) + '</span>').join('')
function apply(light: boolean) {
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  theme.setAttribute('aria-pressed', String(light))
  theme.title = light ? 'Dark theme' : 'Light theme'
}
try {
  apply(localStorage.getItem('airchestra:theme') === 'light')
} catch {
  apply(false)
}
theme.onclick = () => {
  apply(document.documentElement.dataset.theme !== 'light')
  try {
    localStorage.setItem('airchestra:theme', document.documentElement.dataset.theme!)
  } catch {
    /* private session */
  }
}

export function monitor(ctx: AudioContext, node: AudioNode) {
  const meter = ctx.createAnalyser()
  meter.fftSize = 2048
  node.connect(meter)
  const values = new Float32Array(meter.fftSize)
  const bar = document.querySelector<HTMLElement>('.signal i')!
  let level = 0,
    last = 0
  function frame(now: number) {
    if (ctx.state === 'closed') {
      bar.style.transform = 'scaleX(0)'
      return
    }
    if (now - last > 40) {
      meter.getFloatTimeDomainData(values)
      let peak = 0
      for (const v of values) peak = Math.max(peak, Math.abs(v))
      level = Math.max(level - 0.055, 1 + Math.log10(peak || 0.001) / 3, 0)
      bar.style.transform = 'scaleX(' + Math.min(level, 1) + ')'
      last = now
    }
    requestAnimationFrame(frame)
  }
  frame(0)
}

type Lane = {
  positions: number[]
  audio: Blob
  instrument: InstrumentId
  mix: { volume: number; muted: boolean; name: string; solo: boolean }
}
type Tempo = { sync: boolean; bars: number; bpm: number; click: boolean }
const cache = new WeakMap<Blob, Promise<number[]>>()
function waveform(audio: Blob) {
  const existing = cache.get(audio)
  if (existing) return existing
  const read = audio.arrayBuffer().then((buffer) => {
    const pcm = new Float32Array(buffer)
    const peaks = Array<number>(320).fill(0)
    for (let i = 0; i < pcm.length; i++) {
      const j = Math.floor((i * peaks.length) / pcm.length)
      peaks[j] = Math.max(peaks[j], Math.abs(pcm[i]))
    }
    return peaks
  })
  cache.set(audio, read)
  return read
}

// The tape remains the playback clock and owns persistent audio. Each recorded
// blob retains its Studio track identity across fader, title and order changes.
export function timeline(studio: Studio) {
  const ids = new Map<Blob, string>()
  const rows = $('lanes')
  const scale = $('scale')
  const colors = [
    '#73dfc4',
    '#ff9e76',
    '#a4b2ff',
    '#efcc74',
    '#f99bb6',
    '#87d3ff',
    '#c3ee84',
    '#cfa4ff',
  ]
  return (layers: Lane[], tempo: Tempo) => {
    const state = studio.getTransport()
    if (state.bpm !== tempo.bpm) studio.setBpm(tempo.bpm)
    if (state.loopBars !== tempo.bars) studio.setLoopBars(tempo.bars)
    const click = tempo.sync && tempo.click
    studio.setMetronome(click)
    for (const [blob, id] of ids)
      if (!layers.some((l) => l.audio === blob)) {
        studio.removeTrack(id)
        ids.delete(blob)
      }
    for (const { audio, instrument, mix } of layers) {
      const track =
        studio.getProject().tracks.find((t) => t.id === ids.get(audio)) ??
        studio.addTrack(instrument, mix.name)
      if (!track) continue
      ids.set(audio, track.id)
      if (track.name !== mix.name) studio.renameTrack(track.id, mix.name)
      if (track.volume !== mix.volume) studio.setVolume(track.id, mix.volume)
      if (track.muted !== mix.muted) studio.setMuted(track.id, mix.muted)
    }
    const project = studio.getProject()
    scale.replaceChildren()
    for (let n = 0; n < (tempo.sync ? project.loopBars * 4 : 8); n++) {
      const tick = document.createElement('span')
      tick.textContent = tempo.sync
        ? Math.floor(n / 4) + 1 + '.' + ((n % 4) + 1)
        : String(n + 1).padStart(2, '0')
      scale.append(tick)
    }
    rows.replaceChildren()
    const solo = layers.some((l) => l.mix.solo)
    layers.forEach(({ audio, mix, positions }, i) => {
      const track = project.tracks.find((t) => t.id === ids.get(audio))
      if (!track) return
      const row = document.createElement('button')
      row.className = 'lane'
      row.dataset.hits = String(positions.length)
      row.title = 'Mix ' + track.name + ' · ' + positions.length + ' attacks'
      row.setAttribute('aria-label', row.title)
      row.onclick = () => {
        if ($('mixer').hidden) $('mix').click()
        document.querySelectorAll<HTMLInputElement>('.track-name')[i]?.focus()
      }
      if (track.muted || (solo && !mix.solo) || track.volume === 0) row.classList.add('silent')
      row.style.setProperty('--color', colors[i % colors.length])
      const name = document.createElement('span')
      name.textContent = track.name
      const wave = document.createElement('canvas')
      wave.width = 1280
      wave.height = 96
      row.append(wave, name)
      rows.append(row)
      void waveform(audio)
        .then((peaks) => {
          if (!row.isConnected) return
          const g = wave.getContext('2d')!
          g.fillStyle = colors[i % colors.length]
          peaks.forEach((v, j) => {
            const h = 2 + Math.min(1, v * track.volume * 2) * 90
            g.fillRect(4 * j, (96 - h) / 2, 3, h)
          })
          g.fillStyle = '#fff'
          for (const x of positions) g.fillRect(wave.width * x, 0, 2, 18)
        })
        .catch(() => {
          wave.hidden = true
        })
    })
  }
}
