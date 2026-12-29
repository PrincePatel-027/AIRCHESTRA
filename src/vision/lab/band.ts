import type { LabCheckState } from './checks'
import type { ResolvedInstrument } from '../layouts'
import { PAD_TOP, PAD_BOTTOM, FRET_COUNT } from './playable'
import type { Contact } from './technique'

const mint = '#82f1c6',
  amber = '#ffbf65',
  ink = '#0d1918',
  white = '#f3f6ee'

// The same coordinates drive the hot zones, contact indicators and sound.
export function drawBand(
  g: CanvasRenderingContext2D,
  layout: ResolvedInstrument,
  state: LabCheckState,
  contacts: Contact[],
  playing: Set<number>,
  target?: number,
) {
  const { width: w, height: h } = g.canvas
  g.save()
  g.clearRect(0, 0, w, h)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineCap = 'round'
  function box(x: number, y: number, b: number, a: number, fill: string, r = 12, stroke = '') {
    g.beginPath()
    g.roundRect(x, y, b, a, r)
    g.fillStyle = fill
    g.fill()
    if (stroke) {
      g.lineWidth = 1.6
      g.strokeStyle = stroke
      g.stroke()
    }
  }
  function oval(
    x: number,
    y: number,
    rx: number,
    ry: number,
    fill: string,
    stroke = '',
    width = 2,
  ) {
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    g.fillStyle = fill
    g.fill()
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = width
      g.stroke()
    }
  }
  function line(x: number, y: number, endX: number, endY: number, color: string, size = 2) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(endX, endY)
    g.strokeStyle = color
    g.lineWidth = size
    g.stroke()
  }
  function label(x: number, y: number, s: string, color = white, size = 19) {
    g.fillStyle = color
    g.font = '650 ' + size + 'px system-ui'
    g.fillText(s, x, y)
  }
  function tag(x: number, y: number, s: string, active = false) {
    const width = Math.max(56, s.length * 11 + 22)
    box(x - width / 2, y - 17, width, 34, active ? amber : '#0b1717ee', 10)
    label(x, y, s, active ? ink : white, 17)
  }
  const top = PAD_TOP * h,
    bottom = PAD_BOTTOM * h,
    mid = (top + bottom) / 2
  if (layout.id === 'tabla' || layout.id === 'drumkit') {
    const tabla = layout.id === 'tabla'
    const groups = tabla
      ? [layout.lines.slice(0, 2), layout.lines.slice(2)]
      : layout.lines.map((l) => [l])
    for (const [i, group] of groups.entries()) {
      const x = group[0].x0 * w,
        width = group.at(-1)!.x1 * w - x,
        cx = x + width / 2
      const metal = !tabla && i < 3
      const accent = tabla ? (i === 0 ? '#a5d6f0' : '#ffc891') : metal ? '#ffce79' : mint
      const active = group.some((l) => playing.has(l.resolvedNote!))
      const hot = group.some((l) => l.resolvedNote === target)
      const color = active ? amber : hot ? mint : accent
      const r = width / 2 - 5
      box(
        x + 3,
        top,
        width - 6,
        bottom - top,
        active ? '#b9672f54' : '#10221fb0',
        17,
        hot ? mint : color + '66',
      )
      if (tabla) {
        const ry = (bottom - top) / 2 - 15
        oval(cx, mid + 28, r, ry, '#452d20', color)
        for (let n = -4; n <= 4; n++) {
          const offset = (n * r) / 5
          const y = mid + Math.sqrt(1 - (n / 5) ** 2) * ry
          line(cx + offset, y, cx + offset, y + 26, '#efd6ab', 5)
        }
        oval(cx, mid, r, ry, active ? '#ffc686' : '#e1c195', color, 4)
        oval(cx, mid, r - 17, ry - 11, '#fae2b8', '#896649', 2)
        oval(cx + (i === 0 ? r * 0.14 : 0), mid, r * 0.36, ry * 0.54, '#272728', '#735e44', 5)
        for (let n = 0; n < 36; n++) {
          const a = (n * Math.PI) / 18
          oval(cx + (r - 8) * Math.cos(a), mid + (ry - 5) * Math.sin(a), 2.7, 2.1, '#664634')
        }
        tag(cx, top - 31, i === 0 ? 'Bayan · bass' : 'Dayan · treble')
      } else {
        const cy = mid + [-37, -16, -5, 26, 41, -25, 0, 30][i]
        if (metal) {
          line(cx, cy - 22, cx, bottom - 10, '#b6c5c8', 4)
          oval(cx, cy, r, 23, active ? white : '#e0a747', color)
          oval(cx, cy, r - 8, 16, '#0000', '#92601c')
          oval(cx, cy - 4, 11, 9, '#f9dc97', '#85521d')
          if (i === 2) line(cx - r + 6, cy + 18, cx + r - 6, cy + 18, accent, 3)
        } else {
          const kick = group[0].id === 'kick'
          if (!kick) {
            box(cx - r, cy, 2 * r, 48, '#21615c', 5, accent)
            for (const dx of [-0.75, 0, 0.75]) line(cx + r * dx, cy, cx + r * dx, cy + 45, white, 3)
          }
          oval(cx, cy, r, kick ? r : 22, active ? amber : kick ? '#162c30' : '#e2efe9', accent, 4)
          oval(cx, cy, r - 7, kick ? r - 7 : 16, '#0000', '#55716a')
          if (kick) oval(cx + 14, cy + 15, 8, 8, ink, white)
        }
      }
      for (const [j, l] of group.entries()) {
        const on = playing.has(l.resolvedNote!)
        if (j) {
          g.setLineDash([5, 7])
          line(l.x0 * w, top + 4, l.x0 * w, bottom - 2, '#0b1919bd', 3)
          g.setLineDash([])
        }
        if (on || l.resolvedNote === target)
          box(
            l.x0 * w + 4,
            top + 3,
            (l.x1 - l.x0) * w - 8,
            bottom - top - 6,
            on ? '#ffa22e55' : '#7cf3bf44',
            13,
            on ? amber : mint,
          )
        tag(((l.x0 + l.x1) * w) / 2, bottom + 45, l.label, on)
      }
    }
  } else if (layout.id === 'guitar' || layout.id === 'sitar') {
    const guitar = layout.id === 'guitar'
    const first = layout.lines[0],
      x = first.x0 * w,
      end = first.x1 * w
    const c = ((first.y + layout.lines.at(-1)!.y) * h) / 2
    box(x - 16, c - 127, end - x + 32, 254, '#2c1c13bc', 42, '#efbc864d')
    oval((x + end) / 2, c, 99, 99, '#110f0ece', '#d4a76e', 5)
    oval((x + end) / 2, c, 86, 86, '#0000', '#b87f58')
    for (const start of [x, end]) box(start - 4, c - 104, 8, 208, '#e5c194', 4)
    for (const [i, l] of layout.lines.entries()) {
      const y = l.y * h
      const hit = guitar ? playing.has(l.resolvedNote!) : state.sitarBend !== undefined
      line(x, y, end, y, '#18120e', 8)
      line(x, y, end, y, hit ? amber : '#ffe5c0', hit ? 6 : 4 - i * 0.4)
    }
    tag((x + end) / 2, c + 158, guitar ? 'Strum up or down' : 'Pluck across the string')
    for (const r of layout.rects) {
      const left = r.x0 * w,
        y = r.y0 * h,
        height = (r.y1 - r.y0) * h,
        width = (r.x1 - r.x0) * w
      if (guitar) {
        const active = state.guitarChordDegree === r.degree
        box(
          left,
          y + 3,
          width,
          height - 6,
          active ? '#8ceccde8' : '#101f1fcd',
          15,
          active ? mint : '#bed3c961',
        )
        label(left + width / 2, y + height / 2, r.label, active ? ink : white, 32)
      } else {
        const cell = width / FRET_COUNT
        for (let j = 0; j < FRET_COUNT; j++) {
          const active = state.sitarFret === j
          box(left + cell * j + 1, y, cell - 2, height, active ? mint : '#132525cf', 8, '#eed2ae88')
          label(left + (j + 0.5) * cell, y + 30, String(j + 1), active ? ink : white, 23)
        }
        line(left, y + height / 2, left + width, y + height / 2, '#ffdfbd', 3)
        tag(left + width / 2, y + height + 35, 'Pull down to bend')
      }
    }
  } else if (layout.id === 'theremin') {
    box(0.04 * w, 0.1 * h, 0.44 * w, 0.8 * h, '#10282169', 22, '#77cbaf82')
    box(0.51 * w, 0.1 * h, 0.45 * w, 0.8 * h, '#1a22386e', 22, '#a2b6ee88')
    oval(0.26 * w, 0.83 * h, 0.16 * w, 18, '#0000', mint, 5)
    line(0.92 * w, 0.18 * h, 0.92 * w, 0.84 * h, '#b4cffc', 7)
    oval(0.92 * w, 0.18 * h, 9, 9, white)
    tag(0.26 * w, 0.17 * h, 'Lift for volume')
    tag(0.7 * w, 0.17 * h, 'Higher pitch →')
    box(
      0.065 * w,
      0.82 * h - state.thereminVolume * h * 0.58,
      9,
      state.thereminVolume * h * 0.58,
      mint,
      4,
    )
  }
  for (const { x, y, grip } of contacts) {
    const px = x * w,
      py = y * h
    if (grip) {
      line(grip.x * w, grip.y * h, px, py, ink, 14)
      line(grip.x * w, grip.y * h, px, py, '#f6cc94', 9)
      oval(grip.x * w, grip.y * h, 12, 12, ink, '#f6cc94')
    }
    oval(px, py, 17, 17, '#0c2929c9', mint, 3)
    oval(px, py, 6, 6, white)
  }
  g.restore()
}
