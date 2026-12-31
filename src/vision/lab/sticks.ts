import type { Contact, Point } from './technique'

// A small mirrored copy is sufficient for solid tape or marker caps.
// Only the detected centroids leave this module. No landmark model needed.
const W = 240,
  H = 180
function hue(data: Uint8ClampedArray, i: number) {
  const r = data[i],
    g = data[i + 1],
    b = data[i + 2]
  const max = Math.max(r, g, b),
    spread = max - Math.min(r, g, b)
  if (max < 60 || spread < Math.max(42, max * 0.4)) return NaN
  const sector =
    max === r ? (g - b) / spread : max === g ? 2 + (b - r) / spread : 4 + (r - g) / spread
  return (sector * 60 + 360) % 360
}

export function tipTracker() {
  const mask = new Uint8Array(W * H),
    queue = new Int32Array(W * H)
  let color = NaN,
    next = 0
  let last: Contact[] = []
  function clear() {
    color = NaN
    last = []
  }
  function choose(data: Uint8ClampedArray, p: Point) {
    clear()
    const x = Math.floor(W * p.x),
      y = Math.floor(H * p.y)
    if (x < 0 || y < 0 || x >= W || y >= H) return false
    color = hue(data, 4 * (y * W + x))
    return Number.isFinite(color)
  }
  function push(data: Uint8ClampedArray) {
    if (!Number.isFinite(color)) return []
    for (let i = 0; i < mask.length; i++) {
      const d = Math.abs(hue(data, i * 4) - color)
      mask[i] = Number(d < 19 || d > 341)
    }
    const blobs: (Point & { size: number })[] = []
    for (let k = 0; k < mask.length; k++) {
      if (!mask[k]) continue
      queue[0] = k
      mask[k] = 0
      let count = 1,
        x = 0,
        y = 0,
        x0 = W,
        x1 = 0,
        y0 = H,
        y1 = 0
      const add = (i: number) => {
        if (mask[i]) {
          mask[i] = 0
          queue[count++] = i
        }
      }
      for (let j = 0; j < count; j++) {
        const i = queue[j],
          u = i % W,
          v = Math.floor(i / W)
        x += u
        y += v
        x0 = Math.min(x0, u)
        x1 = Math.max(x1, u)
        y0 = Math.min(y0, v)
        y1 = Math.max(y1, v)
        if (u > 0) add(i - 1)
        if (u < W - 1) add(i + 1)
        add(i - W)
        add(i + W)
      }
      const w = x1 - x0 + 1,
        h = y1 - y0 + 1
      if (
        count >= 9 &&
        count <= 1000 &&
        Math.min(w, h) >= 3 &&
        Math.max(w, h) <= 42 &&
        count >= w * h * 0.32
      )
        blobs.push({ x: (x / count + 0.5) / W, y: (y / count + 0.5) / H, size: count })
    }
    const tips = blobs.sort((a, b) => b.size - a.size).slice(0, 2)
    // Prefer horizontal continuity. A vertical stroke can cover much of the image.
    const options = last
      .flatMap((prev) =>
        tips.map((p, i) => ({
          i,
          id: prev.id,
          d: Math.hypot(p.x - prev.x, (p.y - prev.y) * 0.32),
        })),
      )
      .sort((a, b) => a.d - b.d)
    const ids = new Map<number, number>()
    for (const { i, id, d } of options) {
      if (d < 0.245 && !ids.has(i) && ![...ids.values()].includes(id)) ids.set(i, id)
    }
    last = tips.map(({ x, y }, i) => ({ id: ids.get(i) ?? --next, x, y }))
    return last
  }
  return { clear, choose, push, ready: () => Number.isFinite(color) }
}

export function stickCamera(video: HTMLVideoElement) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.setTransform(-1, 0, 0, 1, W, 0)
  const tracker = tipTracker()
  function pixels() {
    ctx.drawImage(video, 0, 0, W, H)
    return ctx.getImageData(0, 0, W, H).data
  }
  return {
    clear: tracker.clear,
    ready: tracker.ready,
    choose: (p: Point) => tracker.choose(pixels(), p),
    read: () => (tracker.ready() ? tracker.push(pixels()) : []),
  }
}
