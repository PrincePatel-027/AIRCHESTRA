// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { attachPreview, offerKeysLab } from './preview'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it('offers a single same-tab lab link even after the start screen is replaced', () => {
  const root = document.createElement('div')
  document.body.append(root)
  offerKeysLab(root)
  root.replaceChildren(document.createElement('main'))
  offerKeysLab(root)
  const links = document.querySelectorAll('a')
  expect(links).toHaveLength(1)
  expect(links[0].getAttribute('href')).toBe('/src/vision/lab/')
  expect(links[0].target).toBe('')
})

it('mirrors only the video and paints tracked fingertips at their existing mirrored positions', () => {
  document.body.innerHTML = '<div id="app"><video data-camera-preview></video></div>'
  const video = document.querySelector('video')!
  const arc = vi.fn(),
    clearRect = vi.fn()
  const canvas2D: { getContext(type: '2d'): CanvasRenderingContext2D | null } =
    HTMLCanvasElement.prototype
  vi.spyOn(canvas2D, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return {
      canvas: this,
      arc,
      clearRect,
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: () => ({ width: 100 }),
    } as unknown as CanvasRenderingContext2D
  })
  const preview = attachPreview(video)!
  expect(video.style.transform).toBe('scaleX(-1)')
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.25, y: 0.5, z: 0 }))
  preview.draw([{ id: 1, hand: { landmarks, score: 0.95, handedness: 'Right' } }])
  expect(arc).toHaveBeenCalledTimes(21)
  expect(arc.mock.calls.filter(([x, y, r]) => x === 240 && y === 360 && r === 10)).toHaveLength(5)
  expect(document.body.textContent).toContain('1 / 2')
  preview.draw([])
  expect(clearRect).toHaveBeenCalledTimes(2)
  expect(document.body.textContent).toContain('Show your palm')
  preview.stop()
  expect(document.querySelector('#app > video')).toBe(video)
  expect(video.style.transform).toBe('')
  expect(document.querySelector('canvas')).toBeNull()
})

it('leaves unrelated videos alone', () => {
  const video = document.createElement('video')
  document.body.append(video)
  expect(attachPreview(video)).toBeUndefined()
  expect(video.style.transform).toBe('')
})
