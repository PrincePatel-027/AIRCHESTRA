import { afterEach, describe, expect, it, vi } from 'vitest'

import { bus } from './bus'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('bus', () => {
  it('calls subscribers in subscription order', () => {
    const calls: string[] = []
    const unsubscribeFirst = bus.on('note:off', ({ id }) => calls.push(`first:${id}`))
    const unsubscribeSecond = bus.on('note:off', ({ id }) => calls.push(`second:${id}`))

    bus.emit('note:off', { id: 'note-1', time: 1 })

    expect(calls).toEqual(['first:note-1', 'second:note-1'])
    unsubscribeFirst()
    unsubscribeSecond()
  })

  it('stops calling an unsubscribed handler', () => {
    const calls: string[] = []
    const unsubscribe = bus.on('note:off', ({ id }) => calls.push(id))

    bus.emit('note:off', { id: 'before', time: 1 })
    unsubscribe()
    bus.emit('note:off', { id: 'after', time: 2 })

    expect(calls).toEqual(['before'])
  })

  it('continues after a throwing handler and surfaces the error in development', () => {
    const error = new Error('broken subscriber')
    const calls: string[] = []
    const microtasks: VoidFunction[] = []
    vi.stubGlobal('queueMicrotask', (callback: VoidFunction) => {
      microtasks.push(callback)
    })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const unsubscribeThrowing = bus.on('note:off', () => {
      throw error
    })
    const unsubscribeFollowing = bus.on('note:off', ({ id }) => calls.push(id))

    bus.emit('note:off', { id: 'note-2', time: 2 })

    expect(calls).toEqual(['note-2'])
    expect(consoleError).toHaveBeenCalledWith('bus handler failed for note:off', error)
    expect(microtasks).toHaveLength(1)
    expect(microtasks[0]).toThrow(error)
    unsubscribeThrowing()
    unsubscribeFollowing()
  })
})
