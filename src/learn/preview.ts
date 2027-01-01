import { bindScreenKey } from './screen'
import { mountAlong } from './along'
import { letter, cueFor } from './keys'
import { connectPractice } from './input'
import { camera } from './camera'
import { lessons, noteName, practice } from './practice'
const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
let index = 0
let lesson = practice(lessons[0])
let sound = true
let audio: AudioContext | undefined
export function practiceContext() {
  return (audio ??= new AudioContext())
}
const keys = el('#keys')
const nav = el('nav')
const passed = new Set<number>()
const next = el<HTMLButtonElement>('#next')
const listen = el<HTMLButtonElement>('#listen')
const soundToggle = el('#sound')
let voice: GainNode | undefined

// One isolated reference tone per deliberate press. No backing track or autoplay.
async function hear(note: number) {
  if (!sound) return
  try {
    const ctx = (audio ??= new AudioContext())
    if (ctx.state !== 'running') await ctx.resume()
    if (!sound) return
    const t = ctx.currentTime
    silence()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    voice = gain
    osc.frequency.value = 440 * 2 ** ((note - 69) / 12)
    osc.type = 'triangle'
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.16, t + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.78)
    osc.connect(gain).connect(ctx.destination)
    osc.onended = () => {
      osc.disconnect()
      gain.disconnect()
      if (voice === gain) voice = undefined
    }
    osc.start(t)
    osc.stop(t + 0.8)
  } catch {
    el('#feedback').textContent = 'Audio unavailable. You can still follow the marked keys.'
  }
}
function silence() {
  if (audio && voice) {
    voice.gain.cancelScheduledValues(audio.currentTime)
    voice.gain.setTargetAtTime(0, audio.currentTime, 0.008)
  }
}

let view: ReturnType<typeof camera> | undefined
let input: ReturnType<typeof connectPractice>
let along: ReturnType<typeof mountAlong> | undefined
function grade(midi: number, time?: number) {
  keys
    .querySelector(`[data-midi="${midi}"]`)
    ?.animate([{ background: '#97e1c2', translate: '0 2px' }, {}], { duration: 200 })
  if (along) {
    if (along.press(midi, time)) void hear(midi)
    return
  }
  if (lesson.state().completed) return
  input?.reset()
  void hear(midi)
  if (lesson.press(midi).completed) passed.add(index)
  render()
  if (lesson.state().completed) next.focus({ preventScroll: true })
}
export function keyboardOnly() {
  input = connectPractice(
    grade,
    () => {},
    () => true,
  )
}
export function enableCamera(
  start: Parameters<typeof camera>[0],
  expired: Parameters<typeof connectPractice>[2],
) {
  const connect = () =>
    connectPractice(
      grade,
      (visible) => {
        view?.tracking(visible)
      },
      expired,
    )
  input?.dispose()
  input = connect()
  // L1's development overlay attaches to the same video host as in the app.
  el('[data-video]').id = 'app'
  view = camera(
    start,
    () => (audio ??= new AudioContext()),
    () => input.pause(),
    () => {
      input.dispose()
      input = connect()
    },
    render,
  )
  if (along) along.refresh()
  else view.mark(lesson.state().target)
}
const playAlong = new URLSearchParams(location.search).has('play')
let whites = 0
for (let midi = 60; midi <= 72; midi++) {
  const name = noteName(midi)
  const key = document.createElement('button')
  const sharp = name.includes('♯')
  key.className = sharp ? 'black' : 'white'
  if (sharp) key.style.left = whites * 12.5 + '%'
  else whites++
  key.dataset.midi = String(midi)
  key.setAttribute('aria-label', name.replace('♯', ' sharp '))
  key.textContent = sharp ? '' : name
  if (!sharp) {
    const cap = document.createElement('kbd')
    cap.textContent = letter(midi)
    key.append(cap)
    key.setAttribute('aria-keyshortcuts', letter(midi))
  }
  if (playAlong) {
    bindScreenKey(
      key,
      () => (audio ??= new AudioContext()),
      (time) => grade(midi, time),
    )
  } else {
    key.onclick = () => grade(midi)
    key.onkeydown = (e) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault()
    }
  }
  keys.append(key)
}
function choose(i: number) {
  input?.reset()
  silence()
  index = i
  lesson = practice(lessons[i])
  render()
}
lessons.forEach(({ title }, i) => {
  const button = document.createElement('button')
  button.setAttribute('aria-label', `Lesson ${i + 1}: ${title}`)
  button.title = title
  button.onclick = () => choose(i)
  nav.append(button)
})
function render() {
  if (along) {
    along.refresh()
    return
  }
  const exercise = lessons[index]
  const { target, step, completed, hint, wrongKeys } = lesson.state()
  const live = !el('#stage').hidden
  view?.mark(target)
  const allDone = completed && passed.size === lessons.length
  Array.from(nav.children).forEach((b, i) => {
    b.setAttribute('aria-current', index === i ? 'step' : 'false')
    b.classList.toggle('passed', passed.has(i))
  })
  el('#count').textContent =
    `Lesson ${String(index + 1).padStart(2, '0')} / ${String(lessons.length).padStart(2, '0')}`
  el('h1').textContent = completed
    ? allDone
      ? `${lessons.length} lessons complete`
      : 'Nicely played!'
    : exercise.title
  el('#tip').textContent = completed
    ? `${step} correct ${step === 1 ? 'press' : 'presses'} · ${wrongKeys} ${wrongKeys === 1 ? 'wrong key' : 'wrong keys'}. ${allDone ? 'You can now find middle C and climb a full octave.' : 'Try the next exercise when you’re ready.'}`
    : live
      ? exercise.cameraTip
      : exercise.tip
  for (const key of keys.querySelectorAll('button')) {
    const active = Number(key.dataset.midi) === target
    key.classList.toggle('target', active)
    key.setAttribute(
      'aria-label',
      noteName(Number(key.dataset.midi)).replace('♯', ' sharp ') +
        (active ? ', play this key' : ''),
    )
    key.disabled = completed
  }
  el('#target').textContent = target === undefined ? '✓' : cueFor(target)
  el('#cue').textContent = completed ? 'Complete' : `Play · ${step + 1} of ${exercise.notes.length}`
  el('#feedback').textContent = completed
    ? `${passed.size} of ${lessons.length} lessons complete.`
    : hint ||
      (live
        ? `Tap your index finger down through ${noteName(target!)}.`
        : `Press ${letter(target!)} on your keyboard or tap ${noteName(target!)}.`)
  listen.hidden = completed
  next.hidden = !completed
  next.textContent = allDone ? 'Start again ↺' : 'Next lesson →'
}
// In the app, play demonstrations directly on the rack so they cannot grade or record themselves.
listen.onclick = () => {
  const target = lesson.state().target
  if (target !== undefined) void hear(target)
}
soundToggle.onclick = () => {
  sound = !sound
  if (!sound) silence()
  soundToggle.textContent = sound ? 'Sound on' : 'Sound off'
  soundToggle.setAttribute('aria-pressed', String(sound))
  listen.disabled = !sound
  along?.soundChanged()
}
el('#retry').onclick = () => choose(index)
next.onclick = () => {
  if (passed.size === lessons.length) {
    passed.clear()
    choose(0)
  } else {
    const upcoming = lessons.findIndex((_, i) => i > index && !passed.has(i))
    choose(upcoming < 0 ? lessons.findIndex((_, i) => !passed.has(i)) : upcoming)
  }
  el<HTMLButtonElement>('.target').focus({ preventScroll: true })
}
if (playAlong) {
  along = mountAlong({
    audio: () => (audio ??= new AudioContext()),
    sound: () => sound,
    reset: () => {
      input?.reset()
      silence()
    },
    mark: (n) => view?.mark(n),
  })
} else render()
