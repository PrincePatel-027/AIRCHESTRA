// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { bindScreenKey } from './screen'

function setup() {
  const key = document.createElement('button')
  const times: number[] = []
  const clock = {
    currentTime: 8.24,
    getOutputTimestamp: () => ({ contextTime: 8, performanceTime: 500 }),
  } as AudioContext
  bindScreenKey(
    key,
    () => clock,
    (t) => times.push(t),
  )
  return { key, times }
}
it.each([200, 694])('scores the down timestamp once even after a %s ms hold', (hold) => {
  const { key, times } = setup()
  const down = new MouseEvent('pointerdown', { button: 0 })
  Object.defineProperty(down, 'timeStamp', { value: 500 })
  key.dispatchEvent(down)
  expect(times).toEqual([8])
  const up = new MouseEvent('click', { detail: 1 })
  Object.defineProperty(up, 'timeStamp', { value: 500 + hold })
  key.dispatchEvent(up)
  expect(times).toEqual([8])
})
it('ignores secondary clicks and key repeats but keeps assistive activation', () => {
  const { key, times } = setup()
  key.dispatchEvent(new MouseEvent('pointerdown', { button: 2 }))
  key.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true }))
  expect(times).toHaveLength(0)
  key.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  key.click()
  expect(times).toHaveLength(2)
})
