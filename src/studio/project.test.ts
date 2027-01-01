import { afterEach, expect, it, vi } from 'vitest'
import { bus } from '../contracts/bus'
import type { StorageStatus } from '../contracts/types'
import { createProjects, blankProject } from './project'
import { createStorage, type Database } from './storage'
import { STORAGE_SCHEMA_VERSION } from './migrate'

function fixture() {
  const data = new Map<string, unknown>()
  let writeError: Error | undefined
  const db: Database = {
    get: async (key) => structuredClone(data.get(key)),
    keys: async () => Array.from(data.keys()),
    getMany: async (keys) => keys.map((k) => structuredClone(data.get(k))),
    setMany: vi.fn(async (entries) => {
      if (writeError) throw writeError
      for (const [k, v] of structuredClone(entries)) data.set(k, v)
    }),
    delMany: async (keys) => {
      for (const k of keys) data.delete(k)
    },
  }
  const persist = vi.fn(async () => true)
  const open = () => {
    const change = vi.fn()
    const service = createProjects(createStorage(db, persist), change)
    return { service, change }
  }
  return {
    db,
    data,
    open,
    persist,
    fail: (e?: Error) => {
      writeError = e
    },
  }
}
afterEach(() => vi.useRealTimers())

it('debounces edits, persists both vocal Blobs and metadata, restores last and deletes without resurrection', async () => {
  vi.useFakeTimers()
  const { db, open, data, persist } = fixture()
  const { service: s } = open()
  await s.ready
  const id = s.current.id
  const audio = new Blob(['tuned']),
    raw = new Blob(['original'])
  const calls = vi.mocked(db.setMany).mock.calls.length
  s.current = {
    ...s.current,
    name: 'First',
    mirrorHands: true,
    tracks: [
      {
        id: 'v',
        instrument: 'vocal',
        name: 'Lead',
        muted: true,
        volume: 0.35,
        notes: [],
        quantize: 0,
        clip: { audio, offset: 0, duration: 1 },
        rawClip: { audio: raw, offset: 0, duration: 1 },
      },
    ],
  }
  await vi.advanceTimersByTimeAsync(400)
  s.current = { ...s.current, bpm: 120 }
  await vi.advanceTimersByTimeAsync(499)
  expect(db.setMany).toHaveBeenCalledTimes(calls)
  await vi.advanceTimersByTimeAsync(1)
  expect(db.setMany).toHaveBeenCalledTimes(calls + 1)
  expect(persist).toHaveBeenCalledOnce()
  expect(data.get('last')).toBe(id)
  expect(data.get('schema')).toBe(STORAGE_SCHEMA_VERSION)
  const { service: restored } = open()
  await restored.ready
  expect(restored.current).toEqual(s.current)
  expect(await restored.current.tracks[0].clip?.audio.text()).toBe('tuned')
  expect(await restored.current.tracks[0].rawClip?.audio.text()).toBe('original')
  restored.newProject('Second')
  expect(restored.current.mirrorHands).toBe(false)
  const second = restored.current.id
  expect(await restored.listProjects()).toHaveLength(2)
  await restored.loadProject(id)
  expect(data.get('last')).toBe(id)
  await restored.deleteProject(second)
  expect(data.get('last')).toBe(id)
  restored.current = { ...restored.current, name: 'Soon gone' }
  await restored.deleteProject(id)
  await vi.advanceTimersByTimeAsync(600)
  expect(data.has('p:' + id)).toBe(false)
  expect(data.has('m:' + id)).toBe(false)
  expect(data.get('last')).not.toBe(id)
  expect(restored.current.id).not.toBe(id)
})

it('upgrades the prior record without mirrorHands and refuses unknown or malformed data', async () => {
  const { data, open } = fixture()
  const original = blankProject('Archived')
  const prior: Partial<typeof original> = { ...original }
  delete prior.mirrorHands
  const key = 'p:' + original.id
  data.set('last', original.id)
  data.set(key, { v: 1, project: prior })
  const { service: s } = open()
  await s.ready
  expect(s.current.mirrorHands).toBe(false)
  expect(data.get(key)).toEqual({ v: 2, project: original })
  for (const broken of [
    { v: 3, project: original },
    { v: 1, project: { ...prior, tracks: [null] } },
  ]) {
    data.set(key, broken)
    const { service: next } = open()
    await next.ready
    expect(next.status).toEqual({ state: 'migration-error', projectName: 'Archived' })
    expect(next.current.id).not.toBe(original.id)
    expect(data.get(key)).toEqual(broken)
  }
})

it('keeps the prior revision on quota, retains unsaved edits on switch and permits retry', async () => {
  const { open, data, fail } = fixture()
  const { service: s } = open()
  await s.ready
  const id = s.current.id
  const old = data.get('p:' + id)
  fail(new DOMException('Full', 'QuotaExceededError'))
  s.current = { ...s.current, name: 'Unsaved' }
  await s.flush()
  expect(s.status.state).toBe('quota')
  expect(s.current.name).toBe('Unsaved')
  expect(data.get('p:' + id)).toEqual(old)
  s.newProject('Another')
  await s.loadProject(id)
  expect(s.current.name).toBe('Unsaved')
  fail()
  await s.flush()
  expect(s.status.state).toBe('persistent')
  expect(data.get('p:' + id)).toMatchObject({ project: { name: 'Unsaved' } })
})

it('opens in memory on database denial, emits status and retains the active session', async () => {
  const { open, db } = fixture()
  db.get = async () => {
    throw new Error('denied')
  }
  const states: StorageStatus[] = []
  const off = bus.on('storage:status', (state) => states.push(state))
  try {
    const { service: s } = open()
    await s.ready
    expect(s.status.state).toBe('memory')
    expect(states.at(-1)).toEqual(s.status)
    s.current = { ...s.current, name: 'Offline' }
    const id = s.current.id
    s.newProject('Next')
    await s.loadProject(id)
    expect(s.current.name).toBe('Offline')
    expect(db.setMany).not.toHaveBeenCalled()
  } finally {
    off()
  }
})

it('never replaces an edit made before startup restoration completes', async () => {
  const { open } = fixture()
  const { service: s } = open()
  await s.ready
  const { service: next } = open()
  next.current = { ...next.current, name: 'Already playing' }
  await next.ready
  expect(next.current.name).toBe('Already playing')
  await next.flush()
})

it('leaves a newer database schema alone, including when the user continues editing', async () => {
  const { data, db, open } = fixture()
  data.set('schema', STORAGE_SCHEMA_VERSION + 1)
  const { service: s } = open()
  await s.ready
  expect(s.status.state).toBe('migration-error')
  s.current = { ...s.current, name: 'Local' }
  await s.flush()
  expect(db.setMany).not.toHaveBeenCalled()
  expect(data.size).toBe(1)
})

it('completes writes in order and keeps edits made during an earlier save', async () => {
  const { db, open, data } = fixture()
  const { service: s } = open()
  await s.ready
  let startWrite!: () => void
  let releaseWrite!: () => void
  const started = new Promise<void>((resolve) => {
    startWrite = resolve
  })
  const unlock = new Promise<void>((resolve) => {
    releaseWrite = resolve
  })
  const save = db.setMany
  db.setMany = async (rows) => {
    startWrite()
    await unlock
    await save(rows)
  }
  s.current = { ...s.current, name: 'Older' }
  const writing = s.flush()
  await started
  s.current = { ...s.current, name: 'Latest' }
  const latest = s.flush()
  releaseWrite()
  await Promise.all([writing, latest])
  expect(data.get('p:' + s.current.id)).toMatchObject({ project: { name: 'Latest' } })
})

it('keeps the old record when upgrade writeback fails and opens recoverable data', async () => {
  const { open, data, fail } = fixture()
  const p = blankProject('Previous')
  const previous = { v: 1, project: { ...p, mirrorHands: undefined } }
  data.set('last', p.id)
  data.set('p:' + p.id, previous)
  fail(new DOMException('No space', 'QuotaExceededError'))
  const { service: s } = open()
  await s.ready
  expect(s.current).toEqual(p)
  expect(s.status.state).toBe('quota')
  expect(data.get('p:' + p.id)).toEqual(previous)
})
