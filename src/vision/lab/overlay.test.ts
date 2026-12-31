import { describe, expect, it, vi } from 'vitest'

import { resolveInstrumentLayout } from '../layouts'
import { drawHands } from './overlay'

function context() {
  const fillRect = vi.fn()
  const strokeRect = vi.fn()
  const fillText = vi.fn()
  const moveTo = vi.fn()
  const lineTo = vi.fn()
  const g = {
    canvas: { width: 960, height: 720 },
    clearRect: vi.fn(),
    fillRect,
    strokeRect,
    fillText,
    beginPath: vi.fn(),
    moveTo,
    lineTo,
    stroke: vi.fn(),
    measureText: () => ({ width: 40 }),
  } as unknown as CanvasRenderingContext2D
  return { g, fillRect, strokeRect, fillText, moveTo, lineTo }
}

describe('strike lab overlay', () => {
  it.each(['tabla', 'drumkit'] as const)(
    'draws every %s zone and label from its resolved layout',
    (instrument) => {
      const layout = resolveInstrumentLayout(instrument, 'C', 'major', false)
      const { g, fillRect, strokeRect, fillText } = context()

      drawHands(g, [], undefined, layout)

      expect(fillRect).toHaveBeenCalledTimes(layout.lines.length)
      expect(strokeRect).toHaveBeenCalledTimes(layout.lines.length)
      expect(fillText.mock.calls.map(([label]) => label)).toEqual(
        layout.lines.map((line) => line.label),
      )
      expect(fillRect.mock.calls[0][0]).toBeCloseTo(layout.lines[0].x0 * g.canvas.width)
      expect(fillRect.mock.calls[0][2]).toBeCloseTo(
        (layout.lines[0].x1 - layout.lines[0].x0) * g.canvas.width,
      )
    },
  )

  it('leaves the keys overlay unchanged', () => {
    const keys = resolveInstrumentLayout('keys', 'C', 'major', false)
    const { g, fillRect, fillText, moveTo } = context()

    drawHands(g, [], undefined, keys)

    expect(fillRect).not.toHaveBeenCalled()
    expect(fillText).not.toHaveBeenCalled()
    expect(moveTo).not.toHaveBeenCalled()
  })
})

describe('string and continuous lab overlays', () => {
  it.each(['guitar', 'sitar', 'theremin'] as const)(
    'draws the exact resolved %s lines, rects and labels',
    (instrument) => {
      const layout = resolveInstrumentLayout(instrument, 'C', 'major', false)
      const { g, strokeRect, fillText, moveTo, lineTo } = context()

      drawHands(g, [], undefined, layout)

      expect(moveTo).toHaveBeenCalledTimes(layout.lines.length)
      expect(lineTo).toHaveBeenCalledTimes(layout.lines.length)
      for (const [index, line] of layout.lines.entries()) {
        expect(moveTo.mock.calls[index]).toEqual([
          line.x0 * g.canvas.width,
          line.y * g.canvas.height,
        ])
        expect(lineTo.mock.calls[index]).toEqual([
          line.x1 * g.canvas.width,
          line.y * g.canvas.height,
        ])
      }
      expect(strokeRect).toHaveBeenCalledTimes(layout.rects.length)
      for (const [index, rect] of layout.rects.entries())
        expect(strokeRect.mock.calls[index]).toEqual([
          rect.x0 * g.canvas.width,
          rect.y0 * g.canvas.height,
          (rect.x1 - rect.x0) * g.canvas.width,
          (rect.y1 - rect.y0) * g.canvas.height,
        ])
      expect(fillText.mock.calls.map(([label]) => label)).toEqual([
        ...layout.lines.map((line) => line.label),
        ...layout.rects.map((rect) => rect.label),
      ])
    },
  )
})
