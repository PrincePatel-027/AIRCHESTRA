import { bus } from '../contracts/bus'
import {
  DEFAULT_BPM,
  DEFAULT_KEY,
  DEFAULT_LOOP_BARS,
  DEFAULT_MIRROR_HANDS,
  DEFAULT_SCALE,
  DEFAULT_TIME_SIG,
} from '../contracts/constants'
import type { Project, StorageStatus } from '../contracts/types'
import { MigrationError } from './migrate'
import { metadata, type createStorage } from './storage'

export const AUTOSAVE_DEBOUNCE_MS = 500

export function blankProject(name: string): Project {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    name,
    bpm: DEFAULT_BPM,
    key: DEFAULT_KEY,
    scale: DEFAULT_SCALE,
    timeSig: DEFAULT_TIME_SIG,
    loopBars: DEFAULT_LOOP_BARS,
    mirrorHands: DEFAULT_MIRROR_HANDS,
    tracks: [],
    createdAt: now,
    updatedAt: now,
  }
}

// The transport and tracks already replace project.current on edits. Observe just
// those assignments, never another Studio's global project:changed events.
export function createProjects(
  storage: ReturnType<typeof createStorage>,
  onOpen: (previous: Project) => void,
) {
  let current = blankProject('Airchestra')
  let status: StorageStatus = { state: 'opening' }
  let writable = true
  let timer: ReturnType<typeof setTimeout> | undefined
  // Keep unsaved revisions accessible across switches, even after quota failure.
  const dirty = new Map<string, Project>()
  let tail = Promise.resolve()
  function queue<T>(task: () => Promise<T>) {
    const result = tail.then(task)
    tail = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }
  function report(next: StorageStatus) {
    if (next.state === status.state && next.projectName === status.projectName) return
    status = next
    bus.emit('storage:status', next)
  }
  function failed(error: unknown) {
    if (error instanceof MigrationError) {
      report({ state: 'migration-error', projectName: error.projectName })
    } else if ((error as { name?: string } | null)?.name === 'QuotaExceededError')
      report({ state: 'quota' })
    else {
      writable = false
      report({ state: 'memory' })
    }
  }
  function replace(p: Project) {
    clearTimeout(timer)
    const previous = current
    current = p
    onOpen(previous)
  }
  async function save(p: Project) {
    if (!writable || dirty.get(p.id) !== p) return
    try {
      await storage.save(p)
      if (dirty.get(p.id) === p) dirty.delete(p.id)
      if (current === p) report({ state: 'persistent' })
    } catch (e) {
      failed(e)
    }
  }
  function flush() {
    clearTimeout(timer)
    const snapshot = current
    if (!writable) dirty.set(snapshot.id, snapshot)
    return queue(() => save(snapshot))
  }
  async function load(id: string, expected: Project, startup = false) {
    const pending = dirty.get(id)
    const row = pending
      ? { project: pending, upgrade: true }
      : writable
        ? await storage.read(id)
        : undefined
    if (current !== expected) return
    if (!row) {
      if (startup) return
      throw new Error('Project does not exist')
    }
    const p = row.project
    if (row.upgrade) dirty.set(id, p)
    try {
      if (writable) {
        if (row.upgrade) {
          await storage.save(p)
          if (dirty.get(id) === p) dirty.delete(id)
        } else if (!startup) await storage.remember(id)
      }
    } catch (e) {
      failed(e)
      if (current === expected) replace(p)
      return
    }
    if (current === expected) {
      replace(p)
      if (writable) report({ state: 'persistent' })
    }
  }
  const initial = current
  const ready = queue(async () => {
    try {
      const id = await storage.last()
      if (current !== initial) {
        report({ state: 'persistent' })
        return
      }
      if (id) {
        await load(id, initial, true)
        if (current !== initial) {
          if (status.state === 'opening') report({ state: 'persistent' })
          return
        }
      }
      dirty.set(initial.id, initial)
      await save(initial)
    } catch (e) {
      if (e instanceof MigrationError && !e.projectName) writable = false
      failed(e)
    }
  })
  return {
    ready,
    flush,
    get current() {
      return current
    },
    set current(p: Project) {
      current = { ...p, updatedAt: Date.now() }
      dirty.set(current.id, current)
      clearTimeout(timer)
      timer = setTimeout(() => {
        void flush()
      }, AUTOSAVE_DEBOUNCE_MS)
    },
    get status() {
      return status
    },
    newProject(name: string) {
      void flush()
      const fresh = blankProject(name)
      dirty.set(fresh.id, fresh)
      replace(fresh)
      void flush()
    },
    async listProjects() {
      return queue(async () => {
        const rows = new Map<string, ReturnType<typeof metadata>>()
        if (writable) {
          try {
            for (const m of await storage.list()) rows.set(m.id, m)
          } catch (e) {
            failed(e)
          }
        }
        for (const p of dirty.values()) rows.set(p.id, metadata(p))
        return Array.from(rows.values()).sort((a, b) => b.updatedAt - a.updatedAt)
      })
    },
    loadProject(id: string) {
      const expected = current
      void flush()
      return queue(async () => {
        if (current !== expected) return
        try {
          await load(id, expected)
        } catch (e) {
          if (e instanceof MigrationError) {
            if (current === expected) replace(blankProject('Airchestra'))
            failed(e)
            return
          }
          throw e
        }
      })
    },
    deleteProject(id: string) {
      return queue(async () => {
        if (writable) {
          try {
            await storage.remove(id)
          } catch (e) {
            failed(e)
            throw e
          }
        }
        dirty.delete(id)
        if (current.id === id) replace(blankProject('Airchestra'))
      })
    },
  }
}
