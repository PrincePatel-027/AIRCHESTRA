import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { bus } from '../contracts/bus'
import { MAX_TRACKS } from '../contracts/constants'
import type { InstrumentId, Project } from '../contracts/types'
import { createTracks } from './tracks'

function makeHarness() {
  const project: { current: Project } = {
    current: {
      id: 'p1',
      name: 'Test',
      bpm: 120,
      key: 'C',
      scale: 'major',
      timeSig: [4, 4],
      loopBars: 2,
      mirrorHands: false,
      tracks: [],
      createdAt: 0,
      updatedAt: 0,
    },
  }
  let count = 0
  const tracks = createTracks({ project, newId: () => `t${++count}` })
  return { project, tracks }
}

let projects: Project[] = []
let transportStates = 0
let unsubscribe: VoidFunction[] = []

beforeEach(() => {
  projects = []
  transportStates = 0
  unsubscribe = [
    bus.on('project:changed', (project) => projects.push(project)),
    bus.on('transport:state', () => transportStates++),
  ]
})

afterEach(() => {
  for (const off of unsubscribe) off()
})

describe('tracks', () => {
  it('adds a track with one instrument and the default mix, emitting project:changed once', () => {
    const h = makeHarness()

    const tabla = h.tracks.add('tabla')
    const keys = h.tracks.add('keys', 'Melody')

    expect(tabla).toEqual({
      id: 't1',
      name: 'tabla',
      instrument: 'tabla',
      notes: [],
      quantize: 0,
      muted: false,
      volume: 1,
    })
    expect(keys).toMatchObject({ id: 't2', name: 'Melody', instrument: 'keys' })
    expect(h.project.current.tracks.map((t) => [t.id, t.instrument])).toEqual([
      ['t1', 'tabla'],
      ['t2', 'keys'],
    ])
    expect(projects).toHaveLength(2)
    expect(projects[0]?.tracks).toHaveLength(1)
    expect(projects[1]).toBe(h.project.current)
    expect(transportStates).toBe(0)
  })

  it(`stops at MAX_TRACKS (${MAX_TRACKS}) and adds again after a removal`, () => {
    const h = makeHarness()
    const instruments: InstrumentId[] = ['tabla', 'drumkit', 'keys', 'guitar', 'sitar', 'theremin']
    for (let i = 0; i < MAX_TRACKS; i++) {
      expect(h.tracks.add(instruments[i % instruments.length])).not.toBeNull()
    }
    const full = h.project.current

    expect(h.tracks.add('vocal')).toBeNull()
    expect(h.project.current).toBe(full)
    expect(h.project.current.tracks).toHaveLength(MAX_TRACKS)
    expect(projects).toHaveLength(MAX_TRACKS)

    h.tracks.remove('t1')
    expect(h.tracks.add('vocal')).toMatchObject({ instrument: 'vocal' })
    expect(h.project.current.tracks).toHaveLength(MAX_TRACKS)
  })

  it('keeps one armed track: arming one disarms the other, null disarms', () => {
    const h = makeHarness()
    h.tracks.add('tabla')
    h.tracks.add('keys')

    expect(h.tracks.armed()).toBeUndefined()
    h.tracks.arm('t1')
    expect(h.tracks.armed()?.id).toBe('t1')
    h.tracks.arm('t2')
    expect(h.tracks.armed()?.id).toBe('t2')
    h.tracks.arm(null)
    expect(h.tracks.armed()).toBeUndefined()

    // Neither Project nor TransportState has an armed field, so arming emits nothing.
    expect(projects).toHaveLength(2)
    expect(transportStates).toBe(0)
    expect(() => h.tracks.arm('missing')).toThrow('no track with id missing')
  })

  it('mutes, sets volume and renames one track, emitting project:changed once each', () => {
    const h = makeHarness()
    h.tracks.add('tabla')
    h.tracks.add('keys')
    projects = []
    const before = h.project.current

    h.tracks.setMuted('t1', true)
    h.tracks.setVolume('t1', 0.25)
    h.tracks.rename('t1', 'Theka')

    expect(projects).toHaveLength(3)
    expect(projects.map((p) => p.tracks[0])).toMatchObject([
      { muted: true, volume: 1, name: 'tabla' },
      { muted: true, volume: 0.25, name: 'tabla' },
      { muted: true, volume: 0.25, name: 'Theka' },
    ])
    expect(h.project.current.tracks[1]).toBe(before.tracks[1]) // the other track is untouched
    expect(before.tracks[0]).toMatchObject({ muted: false, volume: 1, name: 'tabla' })

    h.tracks.setMuted('t1', false)
    expect(h.project.current.tracks[0]).toMatchObject({ muted: false, volume: 0.25 })
  })

  it('rejects a volume outside 0-1 and an unknown track without emitting', () => {
    const h = makeHarness()
    h.tracks.add('tabla')
    projects = []

    expect(() => h.tracks.setVolume('t1', 1.5)).toThrow(RangeError)
    expect(() => h.tracks.setVolume('t1', -0.1)).toThrow(RangeError)
    expect(() => h.tracks.setVolume('t1', Number.NaN)).toThrow(RangeError)
    expect(() => h.tracks.setMuted('missing', true)).toThrow('no track with id missing')
    expect(() => h.tracks.setVolume('missing', 0.5)).toThrow('no track with id missing')
    expect(() => h.tracks.rename('missing', 'x')).toThrow('no track with id missing')
    expect(() => h.tracks.remove('missing')).toThrow('no track with id missing')

    expect(projects).toHaveLength(0)
    expect(h.project.current.tracks[0]?.volume).toBe(1)
    h.tracks.setVolume('t1', 0)
    h.tracks.setVolume('t1', 1)
    expect(projects).toHaveLength(2)
  })

  it('disarms when the armed track is removed and keeps the arm when another one is', () => {
    const h = makeHarness()
    h.tracks.add('tabla')
    h.tracks.add('keys')
    h.tracks.add('drumkit')

    h.tracks.arm('t2')
    h.tracks.remove('t3')
    expect(h.tracks.armed()?.id).toBe('t2')

    h.tracks.remove('t2')
    expect(h.tracks.armed()).toBeUndefined()
    expect(h.project.current.tracks.map((t) => t.id)).toEqual(['t1'])
    expect(projects).toHaveLength(5) // three adds and two removals
  })
})
