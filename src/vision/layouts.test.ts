import { describe, expect, it } from 'vitest'

import { bus } from '../contracts/bus'
import {
  createLayoutResolver,
  guitarVoicing,
  resolveInstrumentLayout,
} from './layouts'

describe('layout resolution', () => {
  it('resolves fixed tabla notes and C-major keys from the contract tables', () => {
    const tabla = resolveInstrumentLayout('tabla', 'C', 'major', false)
    const keys = resolveInstrumentLayout('keys', 'C', 'major', false)

    expect(tabla.lines.find((line) => line.id === 'ge')?.resolvedNote).toBe(63)
    expect(keys.lines.map((line) => line.resolvedNote)).toEqual([
      60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84,
    ])
  })

  it('matches the documented C-major guitar chord-one voicing', () => {
    expect(guitarVoicing('C', 'major', 0)).toEqual([48, 52, 55, 60, 64, 67])
    expect(resolveInstrumentLayout('guitar', 'C', 'major', false).lines.map((line) => line.resolvedNote)).toEqual([
      48, 52, 55, 60, 64, 67,
    ])
  })

  it('resolves hits and overlay geometry from the same mirrored definition', () => {
    const mirrored = resolveInstrumentLayout('guitar', 'C', 'major', true)

    expect(mirrored.lineHand).toBe('Left')
    expect(mirrored.lines[0]).toMatchObject({ id: 's6', resolvedNote: 48 })
    expect(mirrored.lines[0].x0).toBeCloseTo(0.06, 10)
    expect(mirrored.lines[0].x1).toBeCloseTo(0.5, 10)
    expect(mirrored.rects[0]).toMatchObject({ id: 'chord1' })
    expect(mirrored.rects[0].x0).toBeCloseTo(0.64, 10)
    expect(mirrored.rects[0].x1).toBeCloseTo(0.94, 10)
  })

  it('tracks instrument and transport events without redefining contract state', () => {
    const resolver = createLayoutResolver()
    bus.emit('instrument:select', { instrument: 'keys' })
    bus.emit('transport:state', {
      playing: false,
      recording: false,
      bpm: 96,
      timeSig: [4, 4],
      loopBars: 4,
      key: 'D',
      scale: 'minor',
      mirrorHands: false,
      loopStart: 0,
      loopDuration: 10,
    })

    const layout = resolver.current()
    expect(layout.id).toBe('keys')
    expect(layout.lines[0].resolvedNote).toBe(62)
    expect(layout.lines[2].resolvedNote).toBe(65)
    resolver.stop()
  })
})
