import { describe, expect, it, vi } from 'vitest'

import { resolveInstrumentLayout } from '../layouts'
import { drawHands } from './overlay'

function context() {
  const fillRect = vi.fn()
  const strokeRect = vi.fn()
  const fillText = vi.fn()
  const g = {
    canvas: { width: 960, height: 720 },
    clearRect: vi.fn(),
    fillRect,
    strokeRect,
    fillText,
    measureText: () => ({ width: 40 }),
  } as unknown as CanvasRenderingContext2D
  return { g, fillRect, strokeRect, fillText }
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
    const { g, fillRect, fillText } = context()

    drawHands(g, [], undefined, keys)

    expect(fillRect).not.toHaveBeenCalled()
    expect(fillText).not.toHaveBeenCalled()
  })
})
