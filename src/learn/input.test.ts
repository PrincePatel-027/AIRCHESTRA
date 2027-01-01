import { expect, it } from 'vitest'
import { bus } from '../contracts/bus'
import type { NoteEvent } from '../contracts/types'
import { connectPractice } from './input'
import { practice, lessons } from './practice'

const strike: NoteEvent = {
  id: 'p',
  instrument: 'keys',
  source: 'gesture',
  note: 60,
  velocity: 0.8,
  time: 1,
  predicted: true,
}
function frame(visible: boolean, time = 0.95) {
  bus.emit('hand:frame', {
    time,
    timeSource: 'captureTime',
    hands: visible ? [{ handedness: 'Right', score: 1, landmarks: [] }] : [],
  })
}
function hit(noteId = 'p', note = 60, outcome: 'ghost' | 'hit' = 'hit') {
  bus.emit('hit:log', { noteId, note, instrument: 'keys', outcome, predict: true })
}
// Fixture for the expiry policy supplied by the dev host.
const expired = (time: number, last: number) => time - last > 0.1 + 1e-9
function setup() {
  const l = practice(lessons[1])
  const input = connectPractice(
    (n) => l.press(n),
    () => {},
    expired,
  )
  frame(true)
  return { l, input }
}
it('waits for the matching hit, grades once and ignores a replay', () => {
  const { l, input } = setup()
  bus.emit('note:on', strike)
  hit('other')
  hit('p', 62)
  expect(l.state().step).toBe(0)
  hit()
  hit()
  bus.emit('note:on', strike)
  hit()
  expect(l.state().step).toBe(1)
  bus.emit('note:on', { ...strike, id: 'fresh', predicted: false })
  expect(l.state().completed).toBe(true)
  input.dispose()
})
it.each(['cancel', 'ghost', 'reset', 'loss', 'stop'])(
  'discards late strikes after %s',
  (reason) => {
    const { l, input } = setup()
    bus.emit('note:on', strike)
    if (reason === 'cancel') bus.emit('note:cancel', { id: 'p', time: 1 })
    if (reason === 'ghost') hit('p', 60, 'ghost')
    if (reason === 'reset') input.reset()
    if (reason === 'loss') {
      frame(false, 0.98)
      frame(true, 1.051)
    }
    if (reason === 'stop') input.dispose()
    hit()
    expect(l.state()).toMatchObject({ step: 0, wrongKeys: 0 })
    input.dispose()
  },
)
it('keeps keyboard practice working without a hand and ignores playback and other instruments', () => {
  const { l, input } = setup()
  frame(false)
  for (const source of ['loop', 'beatbox', 'hum', 'gesture'] as const)
    bus.emit('note:on', { ...strike, id: source, source, predicted: false })
  bus.emit('note:on', { ...strike, instrument: 'tabla', predicted: false })
  expect(l.state().step).toBe(0)
  const k = { ...strike, id: 'k', source: 'keyboard' as const, predicted: false }
  bus.emit('note:on', k)
  bus.emit('note:on', k)
  expect(l.state().step).toBe(1)
  frame(true)
  bus.emit('note:on', { ...strike, id: 'r', predicted: false })
  expect(l.state().completed).toBe(true)
  input.dispose()
})
it('does not let an old pending prediction answer the next step', () => {
  const { l, input } = setup()
  bus.emit('note:on', strike)
  bus.emit('note:on', { ...strike, id: 'k', source: 'keyboard', predicted: false })
  hit()
  expect(l.state().step).toBe(1)
  input.dispose()
})
it('allows the tracker to start its ID sequence again after a fresh connection', () => {
  const { l, input } = setup()
  bus.emit('note:on', strike)
  hit()
  input.dispose()
  const again = connectPractice(
    (n) => l.press(n),
    () => {},
    expired,
  )
  frame(true)
  bus.emit('note:on', strike)
  hit()
  expect(l.state().completed).toBe(true)
  again.dispose()
})

it.each([0.066, 0.1])('keeps a confirmed strike across a %s second tracking gap', (gap) => {
  const { l, input } = setup()
  bus.emit('note:on', strike)
  frame(false, 0.983)
  expect(l.state().step).toBe(0)
  frame(true, 0.95 + gap)
  hit()
  hit()
  expect(l.state().step).toBe(1)
  input.dispose()
})
it('a hard pause during a brief gap cancels the prediction immediately', () => {
  const { l, input } = setup()
  bus.emit('note:on', strike)
  frame(false, 0.98)
  input.pause()
  frame(true, 1.01)
  hit()
  expect(l.state().step).toBe(0)
  input.dispose()
})
it('reports the confirmed crossing time for rhythm scoring, not the predicted onset', () => {
  const times: (number | undefined)[] = []
  const input = connectPractice(
    (_, time) => times.push(time),
    () => {},
    expired,
  )
  frame(true)
  bus.emit('note:on', strike)
  bus.emit('hit:log', {
    instrument: 'keys',
    note: 60,
    predict: true,
    noteId: 'p',
    outcome: 'hit',
    confirmedTime: 1.03,
  })
  bus.emit('note:on', { ...strike, predicted: false, source: 'keyboard', id: 'key', time: 1.5 })
  expect(times).toEqual([1.03, 1.5])
  input.dispose()
})
