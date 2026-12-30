import { sounds, type DrumHit, type Mallet, type Pad, type Sound } from './drums'
import type { Point } from './strings'

export const ink: Record<Sound, string> = {
  tabla: '#ffbd79',
  kick: '#86e7ff',
  snare: '#fea2bb',
  hat_closed: '#a0ffcf',
}
const tau = Math.PI * 2
export type Kit = { pads: Pad[]; mallets: Mallet[]; path: Point[]; preview?: Pad; sound: Sound }
export function drumView(g: CanvasRenderingContext2D, reduced: boolean) {
  const waves: { hit: DrumHit; time: number; replay: boolean }[] = []
  function line(a: number, b: number, x: number, y: number, c: string, width = 1) {
    g.beginPath()
    g.moveTo(a, b)
    g.lineTo(x, y)
    g.strokeStyle = c
    g.lineWidth = width
    g.stroke()
  }
  function ring(r: number, c: string, width = 1, fill = false) {
    g.beginPath()
    g.arc(0, 0, r, 0, tau)
    if (fill) {
      g.fillStyle = c
      g.fill()
    } else {
      g.lineWidth = width
      g.strokeStyle = c
      g.stroke()
    }
  }
  function head(pad: Pad, w: number, h: number, cover = false) {
    const r = pad.radius * Math.min(w, h),
      c = ink[pad.sound]
    g.save()
    g.translate(pad.center.x * w, pad.center.y * h)
    const face = g.createRadialGradient(0, 0, r * 0.08, 0, 0, r)
    face.addColorStop(0, '#080c18b3')
    face.addColorStop(0.86, c + '38')
    face.addColorStop(1, '#060717c7')
    g.fillStyle = face
    g.beginPath()
    g.arc(0, 0, r, 0, tau)
    g.fill()
    ring(r, c + '17', 14)
    ring(r, c + '66', 4)
    ring(r, c, 1.8)
    ring(r * 0.93, c + 'b0')
    g.save()
    if (pad.sound === 'tabla') {
      for (let i = 0; i < 40; i++) {
        g.rotate(tau / 40)
        line(-r * 0.052, -r * 0.91, 0, -r * 0.81, c + 'bd', 1.3)
        line(r * 0.052, -r * 0.91, 0, -r * 0.81, c + '87')
      }
      ring(r * 0.79, c + 'bd', 1.2)
      ring(r * 0.48, '#080b19bc', 1, true)
      for (let i = 0; i < 4; i++) ring(r * (0.46 - i * 0.045), c + '4c')
    } else if (pad.sound === 'hat_closed') {
      for (let i = 1; i <= 12; i++) ring(r * i * 0.073, c + (i % 3 ? '38' : '85'))
      ring(r * 0.31, '#08101bf5', 1, true)
    } else {
      for (let i = 0; i < 10; i++) {
        g.rotate(tau / 10)
        line(0, -r * 0.985, 0, -r * 0.85, c, 3)
      }
      ring(r * 0.81, c + '84')
      if (pad.sound === 'snare') {
        for (let j = -2; j <= 2; j++) line(-r * 0.78, j * 4, r * 0.78, j * 4, c + '66')
      } else {
        ring(r * 0.64, c + '23', r * 0.12)
        ring(r * 0.52, c + '66')
      }
    }
    g.restore()
    if (!cover) {
      const font = Math.max(10, Math.min(15, r * 0.17))
      g.font = '600 ' + font + 'px system-ui'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const name = sounds[pad.sound]
      const width = g.measureText(name).width + 15
      g.beginPath()
      g.roundRect(-width / 2, -font, width, font * 2, font)
      g.fillStyle = '#070b17d6'
      g.fill()
      g.fillStyle = c
      g.fillText(name, 0, 0)
    }
    g.restore()
  }
  return {
    hit(hit: DrumHit, time: number, replay = false) {
      waves.push({ hit, time, replay })
      if (waves.length > 24) waves.shift()
    },
    clear() {
      waves.length = 0
    },
    get active() {
      return waves.length > 0
    },
    draw(kit: Kit, w: number, h: number, time: number, cover: boolean) {
      const unit = Math.min(w, h)
      for (const pad of kit.pads) head(pad, w, h, cover)
      for (let i = waves.length - 1; i >= 0; i--) {
        const { hit, replay, time: start } = waves[i],
          age = (time - start) / 0.56
        if (age >= 1) {
          waves.splice(i, 1)
          continue
        }
        const pad = hit.pad,
          r = pad.radius * unit,
          c = ink[pad.sound]
        g.save()
        g.globalAlpha = (1 - age) * (replay ? 0.78 : 1)
        if (replay && !kit.pads.some((p) => p.id === pad.id)) head(pad, w, h)
        g.translate(pad.center.x * w, pad.center.y * h)
        ring(r, c + '50', 1, true)
        ring(r, c, 3)
        if (!reduced) {
          ring(r * (1 + age * 0.32), c + 'ae', 1.6)
          g.translate((hit.at.x - pad.center.x) * w, (hit.at.y - pad.center.y) * h)
          ring(r * (0.05 + age * 0.47), '#ffffffbd', 1.5)
          ring(4, '#fff', 1, true)
        }
        g.restore()
      }
      if (kit.preview) {
        g.save()
        g.globalAlpha = 0.72
        head(kit.preview, w, h)
        g.restore()
      }
      if (kit.path.length > 1) {
        g.beginPath()
        for (const p of kit.path) g.lineTo(p.x * w, p.y * h)
        g.lineWidth = 6
        g.strokeStyle = ink[kit.sound] + '4d'
        g.stroke()
        g.lineWidth = 2
        g.strokeStyle = ink[kit.sound]
        g.stroke()
      }
    },
    guides(mallets: Mallet[], w: number, h: number) {
      for (const p of mallets) {
        const c = ink[p.sound]
        g.save()
        g.translate(p.x * w, p.y * h)
        if (p.grip) {
          const dx = (p.grip.x - p.x) * w,
            dy = (p.grip.y - p.y) * h
          line(dx, dy, 0, 0, '#080b18a8', 8)
          line(dx, dy, 0, 0, c, 4)
        }
        ring(p.grip ? 7 : 12, c, 2)
        ring(4, 'white', 1, true)
        g.restore()
      }
    },
  }
}
