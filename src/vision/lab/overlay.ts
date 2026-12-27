import type { ResolvedInstrument } from '../layouts'
import type { TrackedHand } from '../hands'
import { TIPS, type FingerView } from '../gestures/keys'

function drawInstrumentZones(g: CanvasRenderingContext2D, layout: ResolvedInstrument) {
  if (layout.id === 'keys') return
  const { width: w, height: h } = g.canvas
  g.font = '600 16px system-ui'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  if (layout.gesture === 'strike') {
    const zoneHeight = Math.max(34, h * 0.075)
    for (const line of layout.lines) {
      const x = line.x0 * w
      const y = line.y * h
      const width = (line.x1 - line.x0) * w
      g.fillStyle = '#102d27b8'
      g.fillRect(x, y - zoneHeight, width, zoneHeight)
      g.strokeStyle = '#80efc0'
      g.lineWidth = 2
      g.strokeRect(x, y - zoneHeight, width, zoneHeight)
      g.fillStyle = '#e9fff5'
      g.fillText(line.label, x + width / 2, y - zoneHeight / 2)
    }
    return
  }
  for (const line of layout.lines) {
    const x0 = line.x0 * w
    const x1 = line.x1 * w
    const y = line.y * h
    g.strokeStyle = '#80efc0'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(x0, y)
    g.lineTo(x1, y)
    g.stroke()
    g.fillStyle = '#e9fff5'
    g.fillText(line.label, (x0 + x1) / 2, y - 14)
  }
  for (const rect of layout.rects) {
    const x = rect.x0 * w
    const y = rect.y0 * h
    const width = (rect.x1 - rect.x0) * w
    const rectHeight = (rect.y1 - rect.y0) * h
    g.fillStyle = '#102d278c'
    g.fillRect(x, y, width, rectHeight)
    g.strokeStyle = '#80efc0'
    g.lineWidth = 2
    g.strokeRect(x, y, width, rectHeight)
    g.fillStyle = '#e9fff5'
    g.fillText(rect.label, x + width / 2, y + rectHeight / 2)
  }
}

// The tracker already mirrors X. Only the video needs a CSS flip.
export function drawHands(
  g: CanvasRenderingContext2D,
  tracks: TrackedHand[],
  view?: FingerView[],
  layout?: ResolvedInstrument,
) {
  const { width: w, height: h } = g.canvas
  g.clearRect(0, 0, w, h)
  if (layout) drawInstrumentZones(g, layout)
  for (const { id, hand } of tracks) {
    const p = hand.landmarks
    g.strokeStyle = '#0b2e29'
    g.beginPath()
    for (const tip of TIPS) {
      g.moveTo(p[0].x * w, p[0].y * h)
      for (let i = tip - 3; i <= tip; i++) g.lineTo(p[i].x * w, p[i].y * h)
    }
    g.lineWidth = 6
    g.stroke()
    g.lineWidth = 2
    g.strokeStyle = '#80efc0'
    g.stroke()
    g.strokeStyle = '#0b2e29'
    for (const [i, point] of p.entries()) {
      const isTip = TIPS.some((tip) => tip === i)
      const finger = view?.find((f) => f.handId === id && f.point === i)
      g.fillStyle =
        finger?.state === 'down'
          ? '#ffbe65'
          : (!view && isTip) || finger?.state === 'ready'
            ? '#80efc0'
            : '#fafafa'
      g.beginPath()
      g.arc(point.x * w, point.y * h, isTip ? 10 : 4, 0, Math.PI * 2)
      g.fill()
      g.stroke()
    }
    const label = hand.handedness + ' #' + id + ' · ' + Math.round(hand.score * 100) + '% label'
    const x = Math.max(8, Math.min(w - 202, p[0].x * w - 75)),
      y = Math.max(28, Math.min(h - 12, p[0].y * h + 32))
    g.font = 'bold 17px system-ui'
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    g.fillStyle = '#0c1d17'
    g.fillRect(x - 6, y - 20, g.measureText(label).width + 12, 28)
    g.fillStyle = '#fff'
    g.fillText(label, x, y)
  }
}
