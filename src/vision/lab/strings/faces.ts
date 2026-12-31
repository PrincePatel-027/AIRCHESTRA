import type { LabCheckState } from '../checks'
import type { ResolvedInstrument } from '../../layouts'
import { FRET_COUNT, PAD_TOP, PAD_BOTTOM } from '../playable'
import type { Contact } from '../technique'
import { nameOf } from './strings'

const mint = '#85efcf',
  gold = '#ffc080',
  violet = '#c1acff',
  white = '#faf6e9'
const tau = Math.PI * 2
const bindings = 'QWERTYUIOP[]ASD'

// All artwork uses the same normalized surface and geometry as hit testing.
// In camera mode the contact markers are deliberately painted last.
export function face(
  g: CanvasRenderingContext2D,
  layout: ResolvedInstrument,
  state: LabCheckState,
  contacts: Contact[],
  playing: Set<number>,
  camera: boolean,
) {
  const { width: w, height: h } = g.canvas
  const unit = Math.min(w / 940, h / 430)
  const labelSize = Math.max(10, Math.min(18, 14 * unit))
  const mono = 'Consolas, monospace'
  function label(x: number, y: number, s: string, c = white, size = labelSize) {
    g.fillStyle = c
    g.font = '600 ' + size + 'px ' + mono
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(s, x, y)
  }
  function line(x: number, y: number, u: number, v: number, c: string, n = 1) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(u, v)
    g.strokeStyle = c
    g.lineWidth = n
    g.stroke()
  }
  function ring(x: number, y: number, r: number, c: string, n = 1, fill?: string) {
    g.beginPath()
    g.arc(x, y, r, 0, tau)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    g.strokeStyle = c
    g.lineWidth = n
    g.stroke()
  }
  function zone(x: number, y: number, a: number, b: number, c: string, on = false) {
    g.beginPath()
    g.roundRect(x + 2, y + 2, a - 4, b - 4, 5)
    g.fillStyle = on ? c : '#131619' + (camera ? '99' : 'ed')
    g.fill()
    g.strokeStyle = on ? white : c + '4a'
    g.lineWidth = 1
    g.stroke()
  }
  function dial(
    x: number,
    y: number,
    r: number,
    c: string,
    n: number,
    on: boolean,
    kind: 'tabla' | 'metal' | 'skin' | 'hole',
  ) {
    g.save()
    g.translate(x, y)
    if (on) {
      g.shadowBlur = 24
      g.shadowColor = c
    }
    ring(0, 0, r, c, on ? 3 : 1.5, on ? c : '#14161af2')
    g.shadowBlur = 0
    const ink = on ? '#10131a' : c
    ring(0, 0, r * 0.935, ink + '88', 1)
    ring(0, 0, r * 0.76, ink + 'bb', 1.5)
    for (let i = 0; i < n; i++) {
      g.rotate(tau / n)
      line(0, -0.93 * r, 0, -r * (i % 4 ? 0.865 : 0.79), ink + 'bd', i % 4 ? 1 : 1.7)
      if (kind === 'tabla') line(0, -0.93 * r, 0.06 * r, -0.79 * r, ink + '7d')
    }
    if (kind === 'metal') {
      for (let i = 1; i <= 9; i++) ring(0, 0, i * 0.077 * r, ink + '55')
      ring(0, 0, r * 0.17, ink, 1, ink)
    } else if (kind === 'tabla') {
      ring(0, 0, r * 0.66, ink + '44', r * 0.18)
      for (let i = 0; i < 7; i++) ring(0, 0, r * (0.4 - i * 0.046), ink + '66')
    } else if (kind === 'skin') {
      ring(0, 0, r * 0.67, ink + '38', r * 0.08)
      ring(0, 0, r * 0.49, ink + '70')
    } else {
      ring(0, 0, r * 0.72, ink + 'a0', 2, '#090a0c')
      ring(0, 0, r * 0.65, ink + '40')
    }
    g.restore()
  }
  if (layout.gesture === 'strike') {
    const tabla = layout.id === 'tabla'
    const top = h * PAD_TOP,
      height = h * (PAD_BOTTOM - PAD_TOP)
    if (tabla)
      for (const [i, group] of [layout.lines.slice(0, 2), layout.lines.slice(2)].entries()) {
        const x = ((group[0].x0 + group.at(-1)!.x1) * w) / 2
        const r = Math.min(0.167 * w, 0.173 * h) * (i ? 0.84 : 1)
        dial(
          x,
          top - r - 8,
          r,
          i ? mint : gold,
          64,
          group.some((l) => playing.has(l.resolvedNote!)),
          'tabla',
        )
      }
    layout.lines.forEach((l, i) => {
      const x = l.x0 * w,
        width = (l.x1 - l.x0) * w,
        center = x + width * 0.5
      const on = playing.has(l.resolvedNote!)
      const c = tabla ? (i < 2 ? gold : mint) : i < 3 ? gold : i === 4 ? violet : mint
      zone(x, top, width, height, c, on)
      if (!tabla) {
        const r = Math.min(width * 0.37, height * 0.305)
        dial(center, top + height * 0.39, r, c, 36, on, i < 3 ? 'metal' : 'skin')
      }
      const size = Math.min(labelSize * (tabla ? 1.35 : 1), (width * 1.38) / (l.label.length + 1))
      label(
        center,
        top + height * (tabla ? 0.5 : 0.83),
        l.label.toUpperCase(),
        on ? '#14161a' : c,
        size,
      )
      if (!camera)
        label(center, top + height + labelSize * 1.35, bindings[i], on ? white : '#b3b4bb')
      line(x + 7, top + 3, x + width - 7, top + 3, c, 2)
    })
  } else if (layout.id === 'guitar' || layout.id === 'sitar') {
    const guitar = layout.id === 'guitar'
    const a = layout.lines[0],
      x = w * a.x0,
      end = w * a.x1
    const y = (h * (a.y + layout.lines.at(-1)!.y)) / 2,
      r = Math.min(h * 0.29, (end - x) * 0.34)
    dial((x + end) / 2, y, r, guitar ? gold : violet, 96, false, 'hole')
    for (const rect of layout.rects) {
      const start = w * rect.x0,
        top = h * rect.y0,
        height = (rect.y1 - rect.y0) * h
      const count = guitar ? 1 : FRET_COUNT,
        width = (w * (rect.x1 - rect.x0)) / count
      for (let i = 0; i < count; i++) {
        const on = guitar ? state.guitarChordDegree === rect.degree : state.sitarFret === i
        zone(start + width * i, top, width, height, guitar ? gold : violet, on)
        label(
          start + width * (i + 0.5),
          top + height / 2,
          guitar ? rect.label : String(i + 1),
          on ? '#14161a' : white,
          guitar ? labelSize * 1.65 : Math.min(width / 2, labelSize),
        )
      }
    }
    layout.lines.forEach((l, i) => {
      const cy = l.y * h,
        on = guitar ? playing.has(l.resolvedNote!) : playing.size > 0
      const c = on ? mint : guitar ? gold : violet
      line(x, cy, end, cy, '#06070bbb', 7)
      line(x, cy, end, cy, c + '4a', on ? 11 : 5)
      line(x, cy, end, cy, c, on ? 4 : 1.6)
      for (const x0 of [x, end]) ring(x0, cy, 4, c, 1.5, '#13151b')
      if (!camera && guitar) label(x - 16, cy, bindings[i], c, Math.min(h * 0.032, labelSize))
    })
    if (!camera && guitar)
      label(
        (x + end) / 2,
        y + r + 22,
        layout.lines.map((l) => nameOf(l.resolvedNote!)).join('  '),
        gold,
        Math.min(labelSize, w / 65),
      )
  } else {
    for (const rect of layout.rects) {
      const pitch = rect.id === 'pitch'
      const x = rect.x0 * w,
        y = rect.y0 * h,
        width = (rect.x1 - rect.x0) * w,
        height = (rect.y1 - rect.y0) * h
      const c = pitch ? violet : mint
      zone(x, y, width, height, c)
      const active = pitch
        ? Math.max(0, Math.min(1, ((state.thereminPitch ?? 60) - 48) / 24))
        : state.thereminVolume
      for (let i = 0; i <= 48; i++) {
        const t = i / 48
        const v = Math.sin(t * tau * 2) * Math.sin(t * Math.PI)
        const xl = x + width * (0.08 + t * 0.84),
          len = height * (0.045 + (pitch ? Math.abs(v) : t) * 0.16)
        line(xl, y + height * 0.5 - len, xl, y + height * 0.5 + len, t <= active ? c : c + '44', 2)
      }
      label(x + width / 2, y + height * 0.16, pitch ? 'PITCH' : 'VOLUME', c)
      label(
        x + width / 2,
        y + height * 0.86,
        pitch
          ? playing.size
            ? nameOf(state.thereminPitch ?? 60)
            : 'LOW  →  HIGH'
          : Math.round(active * 100) + '%',
        white,
        labelSize * 1.15,
      )
    }
  }
  for (const p of contacts) {
    if (p.grip) {
      line(p.grip.x * w, p.grip.y * h, p.x * w, p.y * h, '#111319', 11)
      line(p.grip.x * w, p.grip.y * h, p.x * w, p.y * h, gold, 6)
    }
    ring(p.x * w, p.y * h, Math.max(5, 10 * unit), white, 2, '#ff7848')
  }
}
