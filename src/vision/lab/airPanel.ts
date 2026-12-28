import type { airKeys } from './air'
import type { VisionFrame } from '../hands'
import { drawSkeletons } from './overlay'
import { motionTake } from './motionTake'

type Air = ReturnType<typeof airKeys>
export function airPanel(
  get: <T extends HTMLElement = HTMLElement>(id: string) => T,
  buttons: Map<number, HTMLButtonElement>,
  now: () => number,
  nameOf: (note: number) => string,
  video: HTMLVideoElement,
) {
  const learn = get<HTMLButtonElement>('learn-tap')
  const standard = get<HTMLButtonElement>('standard-tap')
  const effort = get<HTMLInputElement>('effort')
  const count = get('air-count')
  const status = get('status')
  let engine: Air | undefined
  let teaching = false
  const capture = get<HTMLButtonElement>('motion-take')
  const distance = () => [0.58, 0.82, 1, 1.32, 1.7][Number(effort.value) - 1]
  const motion = motionTake(capture, video, reset, () => ({
    effort: distance(),
    profile: engine?.tapProfile(),
  }))
  function level() {
    get('effort-name').textContent = ['Feather', 'Light', 'Medium', 'Firm', 'Deep'][
      Number(effort.value) - 1
    ]
  }
  function reset() {
    motion.reset()
    teaching = false
    learn.textContent = 'Learn my tap'
    count.textContent = '—'
    engine?.reset(now())
    for (const key of buttons.values()) key.classList.remove('raised')
  }
  learn.onclick = () => {
    if (teaching) return reset()
    if (!engine) return
    motion.reset()
    engine.teach(now())
    teaching = true
    learn.textContent = 'Cancel'
  }
  standard.onclick = () => {
    reset()
    engine?.standard(now())
    standard.hidden = true
  }
  effort.oninput = () => {
    level()
    reset()
  }
  level()
  return {
    reset,
    record: motion.record,
    logNote: motion.logNote,
    showMotion(air: boolean) {
      get('motion-tools').hidden = !air || !motion.enabled
    },
    configure(air: Air | undefined) {
      engine = air
      standard.hidden = true
      learn.disabled = !air
    },
    lock(busy: boolean) {
      capture.disabled = learn.disabled = standard.disabled = effort.disabled = busy || !engine
    },
    effort: distance,
    draw(g: CanvasRenderingContext2D, frame: VisionFrame, result: ReturnType<Air['push']>) {
      const { view, learning, message, custom } = result
      const tracks = frame.tracks ?? []
      // Wrist text covers the key names when the palms face down.
      const { width, height } = g.canvas
      g.clearRect(0, 0, width, height)
      drawSkeletons(g, tracks, view, { identity: false, indexOnly: false })
      if (learning !== teaching) {
        teaching = learning
        learn.textContent = learning ? 'Cancel' : 'Learn my tap'
      }
      standard.hidden = !custom || learning
      const label = view.length + ' / ' + tracks.length * 5
      if (count.textContent !== label) count.textContent = label
      const prompt = !tracks.length
        ? 'Show your fingers and knuckles at a comfortable height.'
        : message ||
          (!view.length
            ? 'Relax your fingers and wait for the note labels.'
            : learning
              ? 'Learning your tap…'
              : view.length < tracks.length * 5
                ? 'Labeled fingers can play. Let the white dots settle.'
                : 'Dip a finger to play its note. Raise it to release.')
      if (status.textContent !== prompt) status.textContent = prompt
      const notes = new Set(view.map((v) => v.note))
      for (const [note, key] of buttons) key.classList.toggle('raised', notes.has(note))
      g.save()
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = 'bold 18px system-ui'
      const labels: { x: number; y: number }[] = []
      for (const v of view) {
        const tip = tracks.find((t) => t.id === v.handId)!.hand.landmarks[v.point]
        const x = Math.max(27, Math.min(width - 27, tip.x * width))
        const y = tip.y * height
        const sign = y > height - 68 ? -1 : 1
        let ty = y + sign * 39
        // Stagger labels on closely spaced and slanted fingers.
        for (
          let i = 0;
          i < 10 && labels.some((b) => Math.abs(b.x - x) < 52 && Math.abs(b.y - ty) < 34);
          i++
        ) {
          const offset = (39 + Math.floor((i + 1) / 2) * 35) * sign
          ty = y + (i % 2 ? offset : -offset)
          if (ty < 18 || ty > height - 18) ty = y + (y < height / 2 ? 1 : -1) * (39 + (i + 1) * 35)
        }
        labels.push({ x, y: ty })
        const color = v.state === 'down' ? '#ffbe65' : '#80efc0'
        g.beginPath()
        g.moveTo(x, y + Math.sign(ty - y) * 12)
        g.lineTo(x, ty)
        g.strokeStyle = color
        g.lineWidth = 2
        g.stroke()
        g.beginPath()
        g.roundRect(x - 23, ty - 15, 46, 30, 9)
        g.fillStyle = '#0c1d17'
        g.fill()
        g.stroke()
        g.fillStyle = color
        g.fillText(nameOf(v.note), x, ty)
        if (v.amount > 0) {
          g.beginPath()
          g.arc(x, y, 15, -Math.PI / 2, (2 * v.amount - 0.5) * Math.PI)
          g.strokeStyle = color
          g.lineWidth = 4
          g.stroke()
        }
      }
      g.restore()
    },
  }
}
