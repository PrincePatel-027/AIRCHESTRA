import { perfToAudio } from '../contracts/clock'
import { letter, cueFor } from './keys'
import { guided, attempt, phrase, pieces } from './score'
import { noteName } from './practice'
import './along.css'

export function mountAlong(options: {
  audio: () => AudioContext
  reset: () => void
  mark: (note?: number) => void
  sound: () => boolean
}) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<T>(selector)!
  document.body.classList.add('along')
  document.title = 'Airchestra · Play Along'
  get('#mode').textContent = 'Lessons'
  get<HTMLAnchorElement>('#mode').href = './index.html'
  get('.meta').hidden = true
  get('nav').hidden = true
  get('.guide').hidden = true
  get('#retry').hidden = true
  get('#next').hidden = true
  get('#arrange').hidden = false
  const song = get<HTMLSelectElement>('#song')
  pieces.forEach((p, i) => song.add(new Option(p.title, String(i))))
  const part = get<HTMLSelectElement>('#part')
  const speed = get<HTMLSelectElement>('#speed')
  const start = get<HTMLButtonElement>('#play')
  const listen = get<HTMLButtonElement>('#demo')
  const info = get('#feedback')
  const roll = get('#roll')
  roll.hidden = false
  const whites = Array.from(document.querySelectorAll<HTMLElement>('.white'))
  const labels = Array.from({ length: 16 }, () => {
    const token = document.createElement('span')
    roll.append(token)
    return token
  })
  let take: ReturnType<typeof attempt> | undefined
  let waiting: ReturnType<typeof guided> | undefined
  let demo = false
  let frame = 0
  let generation = 0
  let output: GainNode | undefined
  let current = -1
  let marked: number | undefined
  const lanes = get('#lanes')
  const selection = () => phrase(pieces[song.selectedIndex], Number(part.value))
  function mark(midi?: number) {
    marked = midi
    options.mark(midi)
    for (const k of whites) k.classList.toggle('target', Number(k.dataset.midi) === midi)
    get('#target').textContent = midi === undefined ? '—' : cueFor(midi)
  }
  function draw(notes: number[], position: number) {
    const next = Math.max(0, Math.floor(position + 0.5))
    if (next !== current) {
      mark(notes[next])
      current = next
    }
    labels.forEach((label, i) => {
      const distance = i - position
      label.hidden = i >= notes.length || distance < -0.5 || distance > 3.4
      if (label.hidden) return
      label.style.top = 79 - distance * 20 + '%'
    })
    const onBeat =
      position >= 0 && next < notes.length && position - next >= 0 && position - next < 0.22
    lanes.classList.toggle('beat', !!take && onBeat)
    const cue =
      position < 0
        ? 'Ready · ' + Math.min(4, Math.ceil(-position))
        : next < notes.length
          ? (demo ? 'Listen' : 'Play') + ' · ' + (next + 1) + ' / ' + notes.length
          : 'Done'
    if (get('#cue').textContent !== cue) get('#cue').textContent = cue
  }
  function stop(message?: string) {
    waiting = undefined
    generation++
    cancelAnimationFrame(frame)
    output?.disconnect()
    output = undefined
    take = undefined
    options.reset()
    for (const control of [song, part, speed]) control.disabled = false
    start.textContent = 'Start'
    listen.disabled = !options.sound()
    listen.textContent = 'Listen'
    current = -1
    const notes = selection()
    labels.forEach((label, i) => {
      if (i >= notes.length) return
      label.textContent = letter(notes[i])
      label.style.left =
        (whites.findIndex((k) => Number(k.dataset.midi) === notes[i]) + 0.5) * 12.5 + '%'
    })
    draw(notes, 0)
    get('#cue').textContent = 'Ready'
    info.textContent =
      message ??
      (speed.value === '0'
        ? 'Press Start. Follow the letters on your laptop keyboard.'
        : 'Press the matching letter when it reaches the gold line.')
  }
  function tone(
    ctx: AudioContext,
    bus: GainNode,
    at: number,
    hz: number,
    length: number,
    level: number,
  ) {
    const wave = ctx.createOscillator()
    const vol = ctx.createGain()
    wave.frequency.value = hz
    vol.gain.setValueAtTime(0, at)
    vol.gain.linearRampToValueAtTime(level, at + 0.006)
    vol.gain.exponentialRampToValueAtTime(0.0001, at + length)
    wave.connect(vol).connect(bus)
    wave.onended = () => {
      wave.disconnect()
      vol.disconnect()
    }
    wave.start(at)
    wave.stop(at + length)
  }
  async function begin(example: boolean) {
    if (take || waiting) {
      stop('Stopped. Start again when ready.')
      return
    }
    const id = ++generation
    try {
      const ctx = options.audio()
      await ctx.resume()
      if (id !== generation) return
      options.reset()
      const notes = selection(),
        bpm = Number(speed.value) || 84
      if (!example && speed.value === '0') {
        waiting = guided(notes)
        demo = false
        for (const control of [song, part, speed]) control.disabled = true
        start.textContent = 'Stop'
        listen.disabled = true
        draw(notes, 0)
        info.textContent = 'Play ' + cueFor(notes[0]) + '. The next note waits for you.'
        return
      }
      const first = ctx.currentTime + 0.08
      const run = attempt(notes, first + (4 * 60) / bpm, bpm)
      take = run
      demo = example
      for (const control of [song, part, speed]) control.disabled = true
      start.textContent = 'Stop'
      listen.disabled = true
      const countIn = 'Four beats to get ready. Follow the gold line.'
      info.textContent = demo ? 'Listen first. Your score stays untouched.' : countIn
      const out = ctx.createGain()
      output = out
      out.gain.value = options.sound() ? 1 : 0
      out.connect(ctx.destination)
      for (let i = -4; i < notes.length; i++) {
        const at = run.start + i * run.beat
        tone(ctx, out, at, i % 4 === 0 ? 1100 : 760, 0.045, 0.06)
        if (demo && i >= 0)
          tone(ctx, out, at, 440 * 2 ** ((notes[i] - 69) / 12), run.beat * 0.78, 0.16)
      }
      function tick() {
        if (id !== generation) return
        const position = (perfToAudio(ctx, performance.now()) - run.start) / run.beat
        if (!demo && position >= 0 && info.textContent === countIn)
          info.textContent = 'Play as the note crosses the gold line.'
        if (position >= notes.length + (demo ? 0 : 0.25)) {
          const s = run.result()
          stop(
            example
              ? 'Your turn. Press Start to try the same phrase.'
              : `Pitch ${s.pitch}/${s.total} · On beat ${s.timing}/${s.total} · Extra taps ${s.extras}`,
          )
          start.textContent = example ? 'Start' : 'Retry'
          return
        }
        draw(notes, position)
        frame = requestAnimationFrame(tick)
      }
      tick()
    } catch {
      if (id === generation) stop('Audio clock unavailable. Try Start again.')
    }
  }
  start.onclick = () => void begin(false)
  listen.onclick = () => void begin(true)
  for (const control of [song, part, speed]) control.onchange = () => stop()
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop('Paused. Restart the phrase when ready.')
  })
  window.addEventListener('pagehide', () => stop())
  stop()
  return {
    // Loading, losing or toggling the optional camera must not destroy a take.
    refresh() {
      options.mark(marked)
    },
    soundChanged() {
      if (output) output.gain.value = options.sound() ? 1 : 0
      listen.disabled = !!take || !!waiting || !options.sound()
    },
    press(midi: number, time?: number) {
      if (demo && take) return false
      if (waiting) {
        const notes = selection()
        const { step, correct } = waiting.press(midi)
        if (step === notes.length) {
          stop(
            'All ' +
              step +
              ' notes played · Extra tries ' +
              waiting.mistakes() +
              '. Try a tempo when ready.',
          )
          start.textContent = 'Retry'
        } else {
          draw(notes, step)
          info.textContent =
            (correct ? 'Next · ' : 'You played ' + noteName(midi) + '. Try ') + cueFor(notes[step])
        }
        return true
      }
      if (take) {
        const message = take.press(midi, time ?? perfToAudio(options.audio(), performance.now()))
        if (message) info.textContent = noteName(midi) + ' · ' + message
      }
      return true
    },
  }
}
