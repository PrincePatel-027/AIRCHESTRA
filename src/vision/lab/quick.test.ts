import { expect, it } from 'vitest'
import { quickCheck } from './quick'
import { playableLayout } from './playable'

const steps = [
  { value: 60, label: 'C4' },
  { value: 62, label: 'D4' },
]
it('requires release of the matching key and ignores stray or cancelled notes', () => {
  const q = quickCheck('keys', steps)
  q.press('wrong', 62)
  q.press('one', 60)
  q.press('two', 60)
  q.release('two')
  expect(q.view().message).toContain('Lift')
  q.release('one', true)
  expect(q.view().target).toBe(60)
  q.press('retry', 60)
  q.release('retry')
  q.skip()
  expect(q.view().message).toBe('1 of 2 detected. Skipped — D4')
})
it.each(['keys', 'tabla', 'drumkit'] as const)('walks the full %s layout once', (instrument) => {
  const targets = playableLayout(instrument).lines.map((l) => ({
    value: l.resolvedNote!,
    label: l.label,
  }))
  const q = quickCheck(instrument, targets)
  for (const { value } of targets) {
    expect(q.view().target).toBe(value)
    q.press('id', value)
    if (instrument === 'keys') q.release('id')
  }
  expect(q.view().done).toBe(true)
})
it('accepts sitar plucks without waiting for sustained notes to end', () => {
  const q = quickCheck('sitar', steps)
  q.press('a', 60)
  expect(q.view().target).toBe(62)
})
it.each(['guitar', 'theremin'] as const)('asks the listener to confirm %s', (instrument) => {
  const q = quickCheck(instrument, steps)
  const first = q.view()
  q.press('a', first.target!)
  expect(q.view()).toEqual(first)
  q.confirm()
  expect(q.view()).not.toEqual(first)
})
