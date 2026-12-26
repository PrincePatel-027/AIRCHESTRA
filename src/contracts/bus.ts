import type {
  ControlChange,
  HandFrame,
  HitLog,
  NoteCancel,
  NoteEvent,
  NoteOff,
  PitchBend,
  PlayableInstrumentId,
  Project,
  SoundStatus,
  StorageStatus,
  TransportState,
  VisionStats,
} from './types'

type Events = {
  'hand:frame': HandFrame
  'vision:stats': VisionStats
  'note:on': NoteEvent
  'note:off': NoteOff
  'note:cancel': NoteCancel
  'note:bend': PitchBend
  control: ControlChange
  'hit:log': HitLog
  'transport:state': TransportState
  'instrument:select': { instrument: PlayableInstrumentId }
  'project:changed': Project
  'sound:status': SoundStatus
  'storage:status': StorageStatus
}

type Handler = (event: unknown) => void

const handlers = new Map<keyof Events, Set<Handler>>()

export const bus: {
  on<K extends keyof Events>(k: K, fn: (e: Events[K]) => void): () => void
  emit<K extends keyof Events>(k: K, e: Events[K]): void
} = {
  on<K extends keyof Events>(k: K, fn: (e: Events[K]) => void): () => void {
    const eventHandlers = handlers.get(k) ?? new Set<Handler>()
    handlers.set(k, eventHandlers)
    // One wrapper per subscription, so the same fn can be subscribed twice.
    const handler: Handler = (e) => fn(e as Events[K])
    eventHandlers.add(handler)

    return () => {
      // Look the set up again: a stale set may have been replaced after it emptied.
      const current = handlers.get(k)
      current?.delete(handler)
      if (current?.size === 0) {
        handlers.delete(k)
      }
    }
  },

  emit<K extends keyof Events>(k: K, e: Events[K]): void {
    const eventHandlers = handlers.get(k)
    if (!eventHandlers) return

    // Snapshot: handlers added during emit wait for the next emit.
    for (const handler of [...eventHandlers]) {
      if (!eventHandlers.has(handler)) continue
      try {
        handler(e)
      } catch (error) {
        console.error(`bus handler failed for ${String(k)}`, error)
        if (import.meta.env.DEV) {
          queueMicrotask(() => {
            throw error
          })
        }
      }
    }
  },
}
