import { expect, it } from 'vitest'
import { SAMPLE_RATE } from '../../../contracts/constants'
import type { TrackedHand } from '../../hands'
import { circlePen, outline, percussion, radii, type DrumHit } from './drums'
import { drumWave } from './percussion'
import { tape, type Marker } from './tape'

const center = { x: 0.38, y: 0.52 }
const shape = { center, radius: 0.12 }
function arc(steps: number, aspect = 4 / 3) {
  const r = radii(shape.radius, aspect)
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: center.x + r.x * Math.cos((2 * Math.PI * i) / steps),
    y: center.y + r.y * Math.sin((2 * Math.PI * i) / steps),
  }))
}
it.each([4 / 3, 16 / 9, 9 / 16])(
  'recognizes a rough circle in either direction on a %f surface',
  (aspect) => {
    const path = arc(12, aspect)
    for (const points of [path.slice(0, -1), path.reverse()]) {
      const result = outline(points, aspect)!
      expect(result.center.x).toBeCloseTo(center.x)
      expect(result.center.y).toBeCloseTo(center.y)
      expect(result.radius).toBeCloseTo(shape.radius)
    }
    expect(outline(path.slice(0, 7), aspect)).toBeUndefined()
    expect(
      outline(
        path.map((p) => ({ ...p, y: p.x })),
        aspect,
      ),
    ).toBeUndefined()
    expect(
      outline(
        path.map((p) => ({ ...p, y: p.y * 0.1 })),
        aspect,
      ),
    ).toBeUndefined()
  },
)
it('commits only a released single pinch, surviving a missed observation and a nearby ID change', () => {
  const pen = circlePen()
  let start = 0
  const frame = (i: number, editing = false) => {
    const p = arc(8)[i]
    return pen.frame(
      start + i / 9,
      i === 3 ? [] : [{ id: i < 4 ? 1 : 2, tip: p ?? center, pinch: p }],
      4 / 3,
      editing,
    )
  }
  for (let i = 0; i < 9; i++) expect(frame(i)).toBeUndefined()
  expect(frame(9)?.radius).toBeCloseTo(0.12)
  expect(pen.path).toHaveLength(0)
  start = 2
  for (let i = 0; i < 9; i++) frame(i, true)
  expect(frame(9)).toBeUndefined()
  start = 4
  for (let i = 0; i < 9; i++) frame(i)
  expect(pen.frame(start + 1.5, [{ id: 2, tip: center }], 4 / 3, false)).toBeUndefined()
  start = 6
  for (let i = 0; i < 9; i++) frame(i)
  pen.frame(
    start + 0.92,
    [1, 2].map((id) => ({ id, tip: center, pinch: center })),
    4 / 3,
    false,
  )
  expect(frame(9)).toBeUndefined()
})

function hand(x: number, y: number, id = 1): TrackedHand {
  const landmarks = Array.from({ length: 21 }, () => ({ x, y, z: 0 }))
  landmarks[0].y += 0.08
  return { id, hand: { landmarks, score: 1, handedness: 'Left' } }
}
function setup() {
  const hits: DrumHit[] = []
  const kit = percussion((hit) => hits.push(hit))
  kit.setAspect(4 / 3)
  kit.place('tabla', shape)
  const frame = (time: number, ...tracks: TrackedHand[]) =>
    kit.frame(
      time,
      tracks,
      tracks.map((t) => ({ id: t.id, tip: t.hand.landmarks[8] })),
    )
  return { kit, hits, frame }
}
it.each([9, 15, 30, 60])('one beat per downstroke with a required lift at %i fps', (fps) => {
  const { frame, hits, kit } = setup()
  kit.place('tabla', { ...shape, center: { x: center.x, y: 0.81 } })
  const play = (i: number, y: number) => frame(i / fps, hand(center.x, y))
  play(0, 0.23)
  play(1, 0.68)
  play(2, 0.84)
  play(3, 0.83)
  play(4, 0.85)
  expect(hits).toHaveLength(1)
  expect(hits[0].at.y).toBeCloseTo(center.y)
  play(5, 0.31)
  play(6, 0.47)
  expect(hits.map((h) => h.pad.id)).toEqual([0, 0])
})
it('suppresses lateral passes, rest, slow drift, missing hands, long frame gaps and drawing', () => {
  const { frame, hits, kit } = setup()
  frame(0, hand(0.12, 0.44))
  frame(0.1, hand(0.4, 0.5))
  frame(0.2)
  for (let i = 0; i < 12; i++) frame(0.3 + i * 0.1, hand(center.x, 0.4 + i * 0.013))
  frame(1.6, hand(center.x, 0.52))
  frame(1.7, hand(center.x, 0.515))
  frame(1.8, hand(center.x, 0.526))
  frame(1.9, hand(center.x, 0.25))
  frame(2.32, hand(center.x, 0.6))
  frame(2.4, hand(center.x, 0.2))
  frame(2.5)
  frame(2.6, hand(center.x, 0.5))
  frame(2.7, hand(center.x, 0.3))
  kit.frame(2.8, [hand(center.x, 0.45)], [{ id: 1, pinch: center, tip: center }])
  frame(2.9, hand(center.x, 0.55))
  expect(hits).toEqual([])
})
it('plays independent palm and virtual stick downbeats even when hand order swaps', () => {
  const { frame, hits, kit } = setup()
  kit.place('snare', { ...shape, center: { x: 0.78, y: 0.52 } })
  frame(0, hand(center.x, 0.29), hand(0.78, 0.36, 2))
  frame(0.1, hand(0.78, 0.62, 2), hand(center.x, 0.48))
  expect(hits.map((h) => h.pad.sound)).toEqual(['snare', 'tabla'])
  expect(kit.mallets[0].grip).toBeDefined()
  expect(kit.mallets[1].grip).toBeUndefined()
  expect(hits[0].at.y).toBeCloseTo(0.52)
})
it('keeps the rim separate from the middle, ignores misses and clears deleted pads', () => {
  const { hits, kit } = setup()
  expect(kit.tap(center)).toBe(true)
  expect(kit.tap({ x: 0.45, y: 0.52 })).toBe(true)
  expect(kit.tap({ x: 0.46, y: 0.61 })).toBe(false)
  expect(hits.map((h) => h.rim)).toEqual([false, true])
  kit.undo()
  expect(kit.tap(center)).toBe(false)
  for (let i = 0; i < 6; i++) expect(kit.add('kick')).toBeTruthy()
  expect(kit.add('snare')).toBeFalsy()
  kit.clear()
  expect(kit.pads).toHaveLength(0)
})
it('replays a drum marker and a pluck in the same take after the live drum is removed', () => {
  const { hits, kit } = setup()
  kit.tap(center)
  const echoes: Marker[] = []
  const engine = tape(1000, (h) => echoes.push(h))
  engine.command({ command: 'record' }, 0)
  engine.command({ hit: hits[0], frame: 0 }, 0)
  engine.render(new Float32Array(160).fill(0.1), new Float32Array(160))
  kit.undo()
  engine.command(
    {
      hit: {
        wire: { id: 0, a: center, b: { x: 0.7, y: 0.44 }, pitch: 61 },
        at: 0.4,
        speed: 1,
        direction: 1,
        fraction: 0,
      },
      frame: 160,
    },
    160,
  )
  engine.render(new Float32Array(160).fill(0.25), new Float32Array(160))
  engine.command({ command: 'record' }, 320)
  engine.render(undefined, new Float32Array(640))
  expect(
    echoes.map((h) => ('pad' in h ? h.pad.sound : 'wire' in h ? h.wire.pitch : h.note)),
  ).toEqual(['tabla', 61, 'tabla', 61])
})
it('has five distinct finite synthetic sounds with tapered ends and exact sample lengths', () => {
  const waves = (['ge', 'na', 'snare', 'kick', 'hat_closed'] as const).map((voice) =>
    drumWave(voice, SAMPLE_RATE),
  )
  expect(waves.map((w) => w.length)).toEqual(
    [0.91, 0.69, 0.39, 0.59, 0.17].map((t) => Math.round(t * SAMPLE_RATE)),
  )
  for (const wave of waves) {
    expect(wave.every(Number.isFinite)).toBe(true)
    expect(wave.some((x) => Math.abs(x) > 0.1)).toBe(true)
    expect(Math.abs(wave[0])).toBe(0)
    expect(Math.abs(wave.at(-1)!)).toBeLessThan(0.0001)
  }
})
