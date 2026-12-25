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

  it('ignores a second unsubscribe and keeps other subscribers', () => {
    const calls: string[] = []
    const unsubscribeFirst = bus.on('note:off', () => calls.push('first'))
    unsubscribeFirst()
    const unsubscribeSecond = bus.on('note:off', () => calls.push('second'))

    unsubscribeFirst()
    bus.emit('note:off', { id: 'a', time: 1 })

    expect(calls).toEqual(['second'])
    unsubscribeSecond()
  })

  it('keeps one delivery when the same handler is subscribed twice and unsubscribed once', () => {
    const calls: string[] = []
    const handler = ({ id }: { id: string }) => calls.push(id)
    const unsubscribeA = bus.on('note:off', handler)
    const unsubscribeB = bus.on('note:off', handler)

    unsubscribeA()
    unsubscribeA()
    bus.emit('note:off', { id: 'h', time: 1 })

    expect(calls).toEqual(['h'])
    unsubscribeB()
    bus.emit('note:off', { id: 'gone', time: 2 })
    expect(calls).toEqual(['h'])
  })

  it('does not skip handlers when one unsubscribes during emit', () => {
    const calls: string[] = []
    const unsubscribeFirst = bus.on('note:off', () => {
      calls.push('first')
      unsubscribeFirst()
    })
    const unsubscribeSecond = bus.on('note:off', () => calls.push('second'))

    bus.emit('note:off', { id: 'a', time: 1 })
    bus.emit('note:off', { id: 'b', time: 2 })

    expect(calls).toEqual(['first', 'second', 'second'])
    unsubscribeSecond()
  })

  it('does not call a handler subscribed during emit until the next emit', () => {
    const calls: string[] = []
    let unsubscribeLate: VoidFunction | undefined
    const unsubscribeFirst = bus.on('note:off', () => {
      calls.push('first')
      unsubscribeLate ??= bus.on('note:off', () => calls.push('late'))
    })

    bus.emit('note:off', { id: 'a', time: 1 })
    expect(calls).toEqual(['first'])
    bus.emit('note:off', { id: 'b', time: 2 })
    expect(calls).toEqual(['first', 'first', 'late'])
    unsubscribeFirst()
    unsubscribeLate?.()
  })

  it('skips a handler removed by an earlier handler in the same emit', () => {
    const calls: string[] = []
    const unsubscribeFirst = bus.on('note:off', () => {
      calls.push('first')
      unsubscribeSecond()
    })
    const unsubscribeSecond = bus.on('note:off', () => calls.push('second'))

    bus.emit('note:off', { id: 'a', time: 1 })

    expect(calls).toEqual(['first'])
    unsubscribeFirst()
  })
})
