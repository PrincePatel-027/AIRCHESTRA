import type { TrackedHand } from '../hands'
import { TIPS, type FingerView } from '../gestures/keys'

// The tracker already mirrors X. Only the video needs a CSS flip.
export function drawHands(g: CanvasRenderingContext2D, tracks: TrackedHand[], view?: FingerView[]) {
  const { width: w, height: h } = g.canvas
  g.clearRect(0, 0, w, h)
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
    g.fillStyle = '#0c1d17'
    g.fillRect(x - 6, y - 20, g.measureText(label).width + 12, 28)
    g.fillStyle = '#fff'
    g.fillText(label, x, y)
  }
}
