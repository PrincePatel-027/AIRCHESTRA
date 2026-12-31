// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Studio, Voice } from '../contracts/api'

import { bus } from '../contracts/bus'
import { perfToAudio } from '../contracts/clock'
import { ENABLED_INSTRUMENTS } from '../contracts/constants'
import { INSTRUMENTS, degreeToMidi } from '../contracts/instruments'
import type { NoteEvent, NoteOff, TransportState } from '../contracts/types'
import {
  KEYBOARD_VELOCITY_PLACEHOLDER,
  RESERVED_CODES,
  defaultKeyMap,
  startKeyboard,
  type KeyLikeEvent,
  type KeyboardHandle,
  type KeyboardOptions,
  type KeyboardTarget,
} from './keyboard'
import { mountUI } from './index'

// T-L6-02 (keyboard part): exact enabled list, expected keys and note numbers, time source,
// note:off on release, no repeat; plus blur, focus and velocity cases (plan review round 8, f.5).

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const noteName = (midi: number) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1) // INSTRUMENTS.md:93

class FakeTarget implements KeyboardTarget {
  listeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
  addEventListener(type: string, fn: EventListenerOrEventListenerObject | null) {
    if (!fn) return
    const set = this.listeners.get(type) ?? new Set()
    set.add(fn)
    this.listeners.set(type, set)
  }
  removeEventListener(type: string, fn: EventListenerOrEventListenerObject | null) {
    if (fn) this.listeners.get(type)?.delete(fn)
  }
  dispatch(type: string, event: object) {
    for (const fn of this.listeners.get(type) ?? []) {
      if (typeof fn === 'function') fn(event as Event)
    }
  }
  count() {
    let n = 0
    for (const set of this.listeners.values()) n += set.size
    return n
  }
}

// getOutputTimestamp says perf 2000 ms is heard at context 5 s, so perf 2500 ms -> 5.5 s.
const ctx = {
  currentTime: 0,
  getOutputTimestamp: () => ({ contextTime: 5, performanceTime: 2000 }),
} as unknown as AudioContext

const body = { tagName: 'BODY', isContentEditable: false, closest: () => null }
const button = { tagName: 'BUTTON', isContentEditable: false, closest: () => null }

function key(code: string, extra: Partial<KeyLikeEvent> = {}): KeyLikeEvent {
  return {
    code,
    repeat: false,
    timeStamp: 2500,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    isComposing: false,
    target: body,
    ...extra,
  }
}

function transport(over: Partial<TransportState>): TransportState {
  return {
    playing: false,
    recording: false,
    bpm: 96,
    timeSig: [4, 4],
    loopBars: 4,
    key: 'C',
    scale: 'major',
    mirrorHands: false,
    loopStart: 0,
    loopDuration: 10,
    ...over,
  }
}

let target: FakeTarget
let ons: NoteEvent[]
let offs: NoteOff[]
let handle: KeyboardHandle | undefined
let unsubs: (() => void)[]
let nextId: number

function start(options: Partial<KeyboardOptions> = {}) {
  handle = startKeyboard({ ctx, target, velocity: 0.65, newId: () => `n${nextId++}`, ...options })
  return handle
}
const down = (code: string, extra?: Partial<KeyLikeEvent>) =>
  target.dispatch('keydown', key(code, extra))
const up = (code: string, extra?: Partial<KeyLikeEvent>) =>
  target.dispatch('keyup', key(code, extra))

beforeEach(() => {
  target = new FakeTarget()
  ons = []
  offs = []
  nextId = 1
  unsubs = [bus.on('note:on', (e) => ons.push(e)), bus.on('note:off', (e) => offs.push(e))]
})

afterEach(() => {
  handle?.stop()
  handle = undefined
  for (const off of unsubs) off()
})

describe('defaultKeyMap', () => {
  it('maps exactly the enabled instruments', () => {
    expect(Object.keys(defaultKeyMap()).sort()).toEqual([...ENABLED_INSTRUMENTS].sort())
    expect(Object.keys(defaultKeyMap()).sort()).toEqual(['drumkit', 'keys', 'tabla'])
    expect(Object.keys(defaultKeyMap(['tabla', 'guitar', 'sitar', 'theremin']))).toEqual(['tabla'])
  })

  it('gives tabla its five pads plus dha with the INSTRUMENTS.md numbers', () => {
    expect(defaultKeyMap().tabla).toEqual({
      KeyA: { note: 63 }, // ge
      KeyS: { note: 64 }, // ke
      KeyD: { note: 62 }, // ta
      KeyF: { note: 61 }, // tin
      KeyG: { note: 60 }, // na
      KeyH: { note: 65 }, // dha (extraNotes)
    })
  })

  it('gives drumkit its eight General MIDI pads in line order', () => {
    const map = defaultKeyMap().drumkit ?? {}
    expect(map).toEqual({
      KeyA: { note: 49 },
      KeyS: { note: 46 },
      KeyD: { note: 42 },
      KeyF: { note: 38 },
      KeyG: { note: 36 },
      KeyH: { note: 48 },
      KeyJ: { note: 45 },
      KeyK: { note: 43 },
    })
    expect(Object.values(map).map((t) => ('note' in t ? t.note : -1))).toEqual(
      INSTRUMENTS.drumkit.lines.map((l) => l.note),
    )
  })

  it('gives keys its 15 scale degrees, with C major note names C4..C6', () => {
    const map = defaultKeyMap().keys ?? {}
    const codes = Object.keys(map)
    expect(codes).toEqual([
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
    ])
    const names = codes.map((c) => {
      const t = map[c]
      return noteName('degree' in t ? degreeToMidi('C', 'major', t.degree) : -1)
    })
    expect(names).toEqual('C4 D4 E4 F4 G4 A4 B4 C5 D5 E5 F5 G5 A5 B5 C6'.split(' '))
  })

  it('never maps Space, Enter, Tab, Escape or the arrow keys', () => {
    for (const map of Object.values(defaultKeyMap())) {
      for (const code of RESERVED_CODES) expect(Object.keys(map)).not.toContain(code)
    }
  })
})

describe('startKeyboard', () => {
  it('emits exactly one note:on with source, note, velocity and perfToAudio time', () => {
    start()
    down('KeyA', { timeStamp: 2500 })
    expect(ons).toEqual([
      { id: 'n1', instrument: 'tabla', note: 63, velocity: 0.65, time: 5.5, source: 'keyboard' },
    ])
    expect(ons[0].time).toBe(perfToAudio(ctx, 2500))
    expect(offs).toEqual([])
  })

  it('emits the matching note:off on key-up, timed from the key-up event', () => {
    start()
    down('KeyG')
    up('KeyG', { timeStamp: 2750 })
    expect(offs).toEqual([{ id: ons[0].id, time: 5.75 }])
    up('KeyG')
    expect(offs).toHaveLength(1)
  })

  it('ignores key repeat and a second key-down while the key is held', () => {
    start()
    down('KeyA')
    down('KeyA', { repeat: true })
    down('KeyA')
    expect(ons).toHaveLength(1)
  })

  it('emits nothing for a repeat even when it is the first event seen', () => {
    start()
    down('KeyA', { repeat: true })
    expect(ons).toEqual([])
  })

  it('defaults to the placeholder velocity 0.8', () => {
    start({ velocity: undefined })
    down('KeyA')
    expect(KEYBOARD_VELOCITY_PLACEHOLDER).toBe(0.8)
    expect(ons[0].velocity).toBe(0.8)
  })

  it('plays when a button has focus', () => {
    start()
    down('KeyA', { target: button })
    expect(ons).toHaveLength(1)
  })

  it.each([
    [
      'text input',
      { tagName: 'INPUT', type: 'text', isContentEditable: false, closest: () => null },
    ],
    [
      'email input',
      { tagName: 'INPUT', type: 'email', isContentEditable: false, closest: () => null },
    ],
    ['input with no type', { tagName: 'INPUT', isContentEditable: false, closest: () => null }],
    ['select', { tagName: 'SELECT', isContentEditable: false, closest: () => null }],
    ['textarea', { tagName: 'TEXTAREA', isContentEditable: false, closest: () => null }],
    ['contenteditable', { tagName: 'DIV', isContentEditable: true, closest: () => null }],
    ['open dialog', { tagName: 'BUTTON', isContentEditable: false, closest: () => ({}) }],
  ])('ignores keys while focus is in a %s', (_name, focused) => {
    start()
    down('KeyA', { target: focused })
    expect(ons).toEqual([])
  })

  it.each(['range', 'checkbox', 'radio'])('plays one note while a %s input has focus', (type) => {
    start()
    const focused = { tagName: 'INPUT', type, isContentEditable: false, closest: () => null }
    down('KeyA', { target: focused })
    down('ArrowUp', { target: focused }) // still reserved
    expect(ons.map((e) => e.note)).toEqual([63])
  })

  it('ignores a key pressed during IME composition', () => {
    start()
    down('KeyA', { isComposing: true })
    expect(ons).toEqual([])
  })

  it('ignores keys while a modal is open', () => {
    let open = true
    start({ isModalOpen: () => open })
    down('KeyA')
    expect(ons).toEqual([])
    open = false
    down('KeyA')
    expect(ons).toHaveLength(1)
  })

  it('ignores Ctrl, Alt and Meta shortcuts', () => {
    start()
    down('KeyA', { ctrlKey: true })
    down('KeyS', { altKey: true })
    down('KeyD', { metaKey: true })
    expect(ons).toEqual([])
  })

  it('never plays a reserved key, even from an injected map', () => {
    start({
      keyMap: { tabla: { Space: { note: 60 }, Enter: { note: 61 }, ArrowUp: { note: 62 } } },
    })
    for (const code of RESERVED_CODES) down(code)
    expect(ons).toEqual([])
  })

  it('releases every held note on window blur and ignores their later key-up', () => {
    start()
    down('KeyA')
    down('KeyS')
    target.dispatch('blur', { timeStamp: 3000 })
    expect(offs).toEqual([
      { id: 'n1', time: 6 },
      { id: 'n2', time: 6 },
    ])
    up('KeyA')
    up('KeyS')
    expect(offs).toHaveLength(2)
    down('KeyA')
    expect(ons).toHaveLength(3)
  })

  it('follows instrument:select and plays only enabled instruments', () => {
    start({ keyMap: { ...defaultKeyMap(), guitar: { KeyA: { note: 40 } } } })
    bus.emit('instrument:select', { instrument: 'drumkit' })
    down('KeyS')
    expect(ons.map((e) => [e.instrument, e.note])).toEqual([['drumkit', 46]])
    bus.emit('instrument:select', { instrument: 'guitar' })
    down('KeyA')
    expect(ons).toHaveLength(1)
  })

  it('plays keys degrees in the key and scale from transport:state', () => {
    start({ instrument: 'keys' })
    down('KeyA')
    bus.emit('transport:state', transport({ key: 'D', scale: 'minor' }))
    down('KeyD')
    expect(ons.map((e) => e.note)).toEqual([60, 65])
  })

  it('ignores an unmapped key', () => {
    start()
    down('KeyZ')
    down('KeyJ') // drumkit has it, tabla does not
    expect(ons).toEqual([])
  })

  it('stop releases held notes and removes every listener', () => {
    start()
    down('KeyA')
    handle?.stop()
    handle = undefined
    expect(offs.map((e) => e.id)).toEqual(['n1'])
    expect(target.count()).toBe(0)
    down('KeyS')
    expect(ons).toHaveLength(1)
  })
})

describe('mountUI wiring (jsdom window and elements)', () => {
  const mount = () => {
    const root = document.createElement('div')
    document.body.replaceChildren(root)
    mountUI(root, {
      ctx,
      studio: {} as Studio,
      voice: {} as Voice,
      media: { camera: false, mic: false },
    })
    return root
  }
  const press = (el: EventTarget, type: 'keydown' | 'keyup', code: string) =>
    el.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }))

  afterEach(() => {
    window.dispatchEvent(new Event('blur')) // release anything a failed test left held
    bus.emit('instrument:select', { instrument: 'tabla' }) // the page-lifetime handle keeps it
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  it('keeps the selected instrument across remounts', () => {
    mount()
    bus.emit('instrument:select', { instrument: 'drumkit' })
    mount()
    mount()
    press(window, 'keydown', 'KeyA')
    press(window, 'keyup', 'KeyA')
    expect(ons.map((e) => [e.instrument, e.note])).toEqual([['drumkit', 49]])
    expect(offs.map((e) => e.id)).toEqual([ons[0].id])
  })

  it('releases held keys when the tab is hidden, and ignores their later key-up', () => {
    mount()
    press(window, 'keydown', 'KeyA')
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    vi.spyOn(performance, 'now').mockReturnValue(3000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(offs).toEqual([{ id: ons[0].id, time: perfToAudio(ctx, 3000) }])
    expect(offs[0].time).toBe(6)
    press(window, 'keyup', 'KeyA')
    expect(offs).toHaveLength(1)
  })

  it('does not release held keys when the tab becomes visible', () => {
    mount()
    press(window, 'keydown', 'KeyA')
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(offs).toEqual([])
  })

  it('plays from a focused range input', () => {
    const root = mount()
    const range = document.createElement('input')
    range.type = 'range'
    root.append(range)
    press(range, 'keydown', 'KeyA')
    expect(ons.map((e) => e.note)).toEqual([63])
  })

  it('plays tabla from a key on the window and releases it on key-up, once after a remount', () => {
    mount()
    mount()
    press(window, 'keydown', 'KeyA')
    press(window, 'keyup', 'KeyA')
    expect(ons.map((e) => [e.instrument, e.note, e.source])).toEqual([['tabla', 63, 'keyboard']])
    expect(offs.map((e) => e.id)).toEqual([ons[0].id])
  })

  it('plays from a focused button but not from a text input or inside an open dialog', () => {
    const root = mount()
    const btn = document.createElement('button')
    const input = document.createElement('input')
    const dialog = document.createElement('dialog')
    const inner = document.createElement('button')
    dialog.setAttribute('open', '')
    dialog.append(inner)
    root.append(btn, input, dialog)
    press(input, 'keydown', 'KeyS')
    press(inner, 'keydown', 'KeyD')
    press(btn, 'keydown', 'KeyA')
    expect(ons.map((e) => e.note)).toEqual([63])
  })

  it('releases a held key on window blur', () => {
    mount()
    press(window, 'keydown', 'KeyA')
    window.dispatchEvent(new Event('blur'))
    expect(offs.map((e) => e.id)).toEqual([ons[0].id])
  })
})
