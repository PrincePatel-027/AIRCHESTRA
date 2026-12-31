import { drumView, type Kit } from './drumView'
import type { Marker } from './tape'
import { nameOf, type Point, type Strike, type Wire } from './strings'
import type { TrackedHand } from '../../hands'
import type { Player } from './strings'

const colors = [
  '#87efff',
  '#ffb38c',
  '#be9eff',
  '#a0f6c7',
  '#ff9ece',
  '#ffdf88',
  '#85a8ff',
  '#6be3d9',
]
const tau = Math.PI * 2
type Motion = { time: number; strength: number; at: number; direction: number }
type Spark = Point & { birth: number; vx: number; vy: number; color: string; life: number }
export function stage(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!
  let w = 0,
    h = 0
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const drums = drumView(g, reduced)
  const vibrations = new Map<number, Motion>()
  const sparks: Spark[] = []
  const echoes = new Map<number, { wire: Wire; time: number }>()
  const color = (s: Wire) => colors[(s.id < 0 ? -1 - s.id : s.id) % colors.length]
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    const dpr = Math.min(1.5, devicePixelRatio)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.lineCap = 'round'
  }
  function splash({ wire: s, at, speed, direction }: Strike, t: number) {
    const strength = Math.min(1, 0.3 + 0.47 * speed)
    vibrations.set(s.id, { at, strength, time: t, direction })
    if (reduced) return
    for (let i = 0; i < 7 + 16 * strength; i++) {
      const a = Math.random() * tau,
        v = (0.25 + 0.75 * Math.random()) * strength
      sparks.push({
        x: s.a.x + (s.b.x - s.a.x) * at,
        y: s.a.y + (s.b.y - s.a.y) * at,
        vx: Math.cos(a) * v * 111,
        vy: Math.sin(a) * v * 118 - 27,
        birth: t,
        life: 0.2 + Math.random() * 0.54,
        color: i % 3 ? color(s) : '#fff',
      })
    }
    if (sparks.length > 180) sparks.splice(0, sparks.length - 180)
  }
  function dot(x: number, y: number, r: number, c: string, stroke = false) {
    g.beginPath()
    g.arc(x, y, r, 0, tau)
    if (stroke) {
      g.strokeStyle = c
      g.lineWidth = 1.4
      g.stroke()
    } else {
      g.fillStyle = c
      g.fill()
    }
  }
  function halo(x: number, y: number, r: number, c: string) {
    const gradient = g.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, c + 'a0')
    gradient.addColorStop(0.25, c + '42')
    gradient.addColorStop(1, c + '00')
    g.fillStyle = gradient
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  function drawWire(s: Wire, t: number, held: boolean, cover: boolean, valid: boolean) {
    const c = valid ? color(s) : '#ff9c95'
    const ax = s.a.x * w,
      ay = s.a.y * h,
      bx = s.b.x * w,
      by = s.b.y * h
    const length = Math.hypot(bx - ax, by - ay)
    const m = vibrations.get(s.id)
    const age = m ? t - m.time : 5
    const live = m && age >= 0 && age < 1.7
    const amp = live
      ? m.strength * Math.exp(-age * 3.4) * (reduced ? 4 : Math.min(36, length * 0.1))
      : 0
    g.save()
    g.translate(ax, ay)
    g.rotate(Math.atan2(by - ay, bx - ax))
    function trace(offset: number) {
      g.beginPath()
      g.moveTo(0, 0)
      if (live || cover) {
        for (let i = 1; i < 92; i++) {
          const u = i / 92
          let y = 0
          if (live) {
            // Damped modes, weighted by the place the fingertip touched.
            for (let k = 1; k <= 5; k++) {
              y +=
                (Math.sin(Math.PI * k * u) *
                  Math.sin(Math.PI * k * m.at) *
                  Math.cos(38 * k * age + offset) *
                  Math.exp(-age * (k - 1) * 2.6)) /
                (k * k)
            }
            y *= amp * m.direction
          }
          if (cover && !reduced) {
            const a = Math.PI * u
            y +=
              Math.sin(a) *
              Math.sin(a * (3 + s.id) + t * 1.45 + offset + s.id) *
              Math.min(24, length * 0.052)
          }
          g.lineTo(u * length, y)
        }
      }
      g.lineTo(length, 0)
    }
    function stroke(col: string, size: number) {
      g.strokeStyle = col
      g.lineWidth = size
      g.stroke()
    }
    if (cover || amp > 1) {
      for (let i = -5; i <= 5; i++) {
        if (i === 0) continue
        trace(i * 0.31)
        stroke(c + (cover ? '5c' : '49'), 0.8)
      }
    }
    trace(0)
    if (!cover) stroke('#0a0d16a8', 5)
    stroke(c + '17', 18)
    stroke(c + '46', 7)
    stroke(c, held ? 4 : 3)
    stroke('#ffffff', amp > 1 || held ? 2 : 1.1)
    for (const x of [0, length]) {
      halo(x, 0, held ? 40 : 25, c)
      dot(x, 0, held ? 13 : 8, '#070b19cf')
      dot(x, 0, held ? 13 : 8, c, true)
      dot(x, 0, held ? 5 : 3.2, '#ffffff')
    }
    if (cover) {
      for (let n = 0; n < 62; n++) {
        const z = Math.sin(77 * n + s.id) * 0.5 + 0.5
        const x = ((n + 0.5) / 62) * length
        const y = Math.sin(n * 7.11 + s.id * 5) * (12 + z * 52) * Math.sin((Math.PI * x) / length)
        g.globalAlpha = 0.12 + 0.53 * z
        dot(x, y, z * 1.3 + 0.2, c)
      }
      g.globalAlpha = 1
    }
    g.restore()
    if (!cover && (held || age < 1.35)) {
      const x = Math.min(w - 30, Math.max(30, (ax + bx) / 2)),
        y = Math.max(24, (ay + by) / 2 - 35)
      g.globalAlpha *= held ? 1 : Math.min(1, (1.35 - age) * 3)
      g.beginPath()
      g.roundRect(x - 27, y - 14, 54, 28, 14)
      g.fillStyle = '#070b16dc'
      g.fill()
      g.font = '600 15px system-ui'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = c
      g.fillText(valid ? nameOf(s.pitch) : '↔', x, y)
      g.globalAlpha = 1
    }
  }
  function fingers(tracks: TrackedHand[], players: Player[]) {
    for (const { id, hand } of tracks) {
      const p = players.find((p) => p.id === id)
      if (!p) continue
      const joint = hand.landmarks
      const color = p.pinch ? '#ffd3a6' : '#a1f6ff'
      g.beginPath()
      for (const path of [
        [0, 1, 2, 3, 4],
        [0, 5, 6, 7, 8],
        [5, 9, 10, 11, 12],
        [9, 13, 14, 15, 16],
        [13, 17, 18, 19, 20],
        [17, 0],
      ]) {
        path.forEach((n, i) => {
          const { x, y } = joint[n]
          if (i) g.lineTo(x * w, y * h)
          else g.moveTo(x * w, y * h)
        })
      }
      g.lineWidth = 1.3
      g.strokeStyle = color + '99'
      g.stroke()
      for (const { x, y } of joint) dot(x * w, y * h, 2, color)
      const { x, y } = p.pinch ?? p.tip
      halo(x * w, y * h, 22, color)
      dot(x * w, y * h, p.pinch ? 14 : 9, color, true)
      dot(x * w, y * h, 4, '#fff')
    }
  }
  function render(
    t: number,
    wires: Wire[],
    editing: Wire | undefined,
    draft: Wire | undefined,
    valid: boolean,
    cover: boolean,
    tracks: TrackedHand[],
    players: Player[],
    kit: Kit,
  ) {
    g.clearRect(0, 0, w, h)
    drums.draw(kit, w, h, t, cover)
    fingers(tracks, players)
    drums.guides(kit.mallets, w, h)
    // Replay the shape as captured, even after the live string is retuned
    // or removed. Keep its vibration separate from simultaneous live playing.
    for (const [id, echo] of echoes) {
      const age = t - echo.time
      if (age > 0.88) {
        echoes.delete(id)
        continue
      }
      g.save()
      g.globalAlpha = Math.max(0, 0.83 - age * 0.94)
      drawWire(echo.wire, t, false, false, true)
      g.restore()
    }
    for (const s of wires) drawWire(s, t, s === editing, cover, true)
    if (draft && !kit.preview) drawWire(draft, t, true, false, valid)
    for (const [id, m] of vibrations) if (t - m.time > 2) vibrations.delete(id)
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i],
        dt = t - p.birth
      if (dt > p.life) {
        sparks.splice(i, 1)
        continue
      }
      if (dt < 0) continue
      const fade = 1 - dt / p.life
      g.globalAlpha = fade
      dot(p.x * w + p.vx * dt, p.y * h + p.vy * dt + 98 * dt * dt, 1.8 * fade + 0.3, p.color)
    }
    g.globalAlpha = 1
  }
  return {
    resize,
    get ringing() {
      return vibrations.size > 0 || drums.active
    },
    render,
    splash,
    beat: drums.hit,
    echo(s: Exclude<Marker, { instrument: string }>, time: number) {
      if ('pad' in s) return drums.hit(s, time, true)
      const wire = { ...s.wire, id: -1 - s.wire.id }
      echoes.set(wire.id, { wire, time })
      splash({ ...s, wire }, time)
    },
    clear() {
      drums.clear()
      echoes.clear()
      sparks.length = 0
      vibrations.clear()
    },
  }
}
