// L6.4 keyboard fallback, non-visual part (TASKS.md L6 item 4, TECH_SPEC 9.5 keyboard.ts).
// DOM-free: it listens on an injected event target and reads only the fields of the events it gets.
// Hints and mouse targets are the visual part and wait for the L6 design approval.
import { bus } from '../contracts/bus'
import { perfToAudio } from '../contracts/clock'
import { DEFAULT_KEY, DEFAULT_SCALE, ENABLED_INSTRUMENTS } from '../contracts/constants'
import { INSTRUMENTS, degreeToMidi } from '../contracts/instruments'
import type { Key, Midi, PlayableInstrumentId, Scale, Velocity } from '../contracts/types'

// shortcut: pending KEYBOARD_VELOCITY in src/contracts/constants.ts (contract-change request on #20,
// https://github.com/PrincePatel-027/AIRCHESTRA/issues/20#issuecomment-8257777270, Vraj's P4 = 0.8).
// Replace this with the import when Prince adds the constant.
export const KEYBOARD_VELOCITY_PLACEHOLDER: Velocity = 0.8

// One target per key: a fixed note (tabla, drumkit) or a scale degree (keys).
export type KeyTarget = { note: Midi } | { degree: number }
// Keyed by KeyboardEvent.code (physical position), so the layout does not move on AZERTY and others.
export type KeyMap = Readonly<
  Partial<Record<PlayableInstrumentId, Readonly<Record<string, KeyTarget>>>>
>

// Never mapped: they operate focused controls (P5c).
export const RESERVED_CODES: readonly string[] = [
  'Space',
  'Enter',
  'NumpadEnter',
  'Tab',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]

// Home row first, then the row above, as in docs/design/mockup-studio.html keyboardLabels.
const ROW: readonly string[] = [
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyF',
  'KeyG',
  'KeyH',
  'KeyJ',
  'KeyK',
  'KeyL',
  'Semicolon',
  'KeyQ',
  'KeyW',
  'KeyE',
  'KeyR',
  'KeyT',
]

function lineMap(id: PlayableInstrumentId): Record<string, KeyTarget> {
  const def = INSTRUMENTS[id]
  const targets: KeyTarget[] = def.lines.map((line) =>
    line.note !== undefined ? { note: line.note } : { degree: line.degree ?? 0 },
  )
  for (const extra of def.extraNotes ?? []) targets.push({ note: extra.note })
  return Object.fromEntries(targets.map((target, i) => [ROW[i], target]))
}

// The map Prince is asked to confirm in the L6.4 PR. Only enabled instruments get one; guitar, sitar
// and theremin maps wait for their own slice (P5d).
export function defaultKeyMap(
  enabled: readonly PlayableInstrumentId[] = ENABLED_INSTRUMENTS,
): KeyMap {
  const map: Partial<Record<PlayableInstrumentId, Record<string, KeyTarget>>> = {}
  for (const id of enabled) {
    if (id === 'tabla' || id === 'drumkit' || id === 'keys') map[id] = lineMap(id)
  }
  return map
}

export interface KeyLikeEvent {
  code: string
  repeat: boolean
  timeStamp: number // performance.now() domain
  ctrlKey: boolean
  altKey: boolean
  metaKey: boolean
  isComposing?: boolean
  target: unknown
}

export type KeyboardTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>

export interface KeyboardOptions {
  ctx: AudioContext
  target: KeyboardTarget // window in the app
  instrument?: PlayableInstrumentId // until the first instrument:select
  velocity?: Velocity
  keyMap?: KeyMap
  enabled?: readonly PlayableInstrumentId[]
  isModalOpen?: () => boolean
  newId?: () => string
}

export interface KeyboardHandle {
  releaseAll(perfMs: number): void // window blur, a hidden tab or a modal opening
  stop(): void
}

interface ElementLike {
  tagName?: unknown
  type?: unknown
  isContentEditable?: unknown
  closest?: unknown
}

// <input> types that take typed text. Range, checkbox, radio and button inputs do not block.
const TEXT_INPUT_TYPES: readonly string[] = [
  '',
  'text',
  'search',
  'email',
  'url',
  'tel',
  'password',
  'number',
]

// Keys are ignored only in a text field, select, textarea, contenteditable element or modal (P5b).
// A focused button does not block them.
function blocksKeys(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return false
  const el = target as ElementLike
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : ''
  if (tag === 'INPUT') {
    const type = typeof el.type === 'string' ? el.type.toLowerCase() : ''
    if (TEXT_INPUT_TYPES.includes(type)) return true
  }
  if (tag === 'SELECT' || tag === 'TEXTAREA') return true
  if (el.isContentEditable === true) return true
  if (typeof el.closest === 'function') {
    const closest = el.closest as (selector: string) => unknown
    return closest.call(el, 'dialog[open], [aria-modal="true"]') != null
  }
  return false
}

export function startKeyboard(options: KeyboardOptions): KeyboardHandle {
  const { ctx, target } = options
  const enabled = options.enabled ?? ENABLED_INSTRUMENTS
  const keyMap = options.keyMap ?? defaultKeyMap(enabled)
  const velocity = options.velocity ?? KEYBOARD_VELOCITY_PLACEHOLDER
  const isModalOpen = options.isModalOpen ?? (() => false)
  const newId = options.newId ?? (() => crypto.randomUUID())

  let instrument: PlayableInstrumentId | undefined = options.instrument ?? enabled[0]
  let key: Key = DEFAULT_KEY
  let scale: Scale = DEFAULT_SCALE
  const held = new Map<string, string>() // code -> NoteEvent.id

  const offSelect = bus.on('instrument:select', (e) => {
    instrument = e.instrument
  })
  const offTransport = bus.on('transport:state', (e) => {
    key = e.key
    scale = e.scale
  })

  const onKeyDown = (raw: Event) => {
    const event = raw as unknown as KeyLikeEvent
    if (event.repeat || event.isComposing) return
    if (event.ctrlKey || event.altKey || event.metaKey) return // browser and text-edit shortcuts
    if (RESERVED_CODES.includes(event.code)) return
    if (held.has(event.code)) return
    if (instrument === undefined || !enabled.includes(instrument)) return
    if (isModalOpen() || blocksKeys(event.target)) return
    const mapped = keyMap[instrument]?.[event.code]
    if (!mapped) return

    const id = newId()
    held.set(event.code, id)
    bus.emit('note:on', {
      id,
      instrument,
      note: 'note' in mapped ? mapped.note : degreeToMidi(key, scale, mapped.degree),
      velocity,
      time: perfToAudio(ctx, event.timeStamp),
      source: 'keyboard',
    })
  }

  // Not filtered by focus: a key pressed outside a text field and released inside one still ends.
  const onKeyUp = (raw: Event) => {
    const event = raw as unknown as KeyLikeEvent
    const id = held.get(event.code)
    if (id === undefined) return // never sounded, or already released by releaseAll
    held.delete(event.code)
    bus.emit('note:off', { id, time: perfToAudio(ctx, event.timeStamp) })
  }

  const releaseAll = (perfMs: number) => {
    if (held.size === 0) return
    const time = perfToAudio(ctx, perfMs)
    for (const id of held.values()) bus.emit('note:off', { id, time })
    held.clear()
  }

  const onBlur = (event: Event) => releaseAll(event.timeStamp)

  target.addEventListener('keydown', onKeyDown)
  target.addEventListener('keyup', onKeyUp)
  target.addEventListener('blur', onBlur)

  return {
    releaseAll,
    stop() {
      releaseAll(performance.now())
      target.removeEventListener('keydown', onKeyDown)
      target.removeEventListener('keyup', onKeyUp)
      target.removeEventListener('blur', onBlur)
      offSelect()
      offTransport()
    },
  }
}
