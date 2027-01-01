import { describe, expect, it } from 'vitest'

import { createUndo } from './undo'

describe('undo', () => {
  it('pops takes last-in first-out, per track', () => {
    const undo = createUndo()
    undo.push('t1', ['a', 'b'])
    undo.push('t2', ['x'])
    undo.push('t1', ['c'])

    expect(undo.pop('t1')).toEqual(['c'])
    expect(undo.pop('t1')).toEqual(['a', 'b'])
    expect(undo.pop('t1')).toBeUndefined()
    expect(undo.pop('t2')).toEqual(['x'])
  })

  it('ignores an empty take and copies the ids it is given', () => {
    const undo = createUndo()
    const ids = ['a']
    undo.push('t1', [])
    undo.push('t1', ids)
    ids.push('later')

    expect(undo.pop('t1')).toEqual(['a'])
    expect(undo.pop('t1')).toBeUndefined()
  })

  it('removes one exact take from anywhere in the stack and leaves the others in order', () => {
    const undo = createUndo()
    undo.push('t1', ['a'])
    undo.push('t1', ['ghost']) // a recording pass whose only note is later cancelled
    undo.push('t1', ['h1']) // an addNotes call after that pass

    undo.remove('t1', ['ghost'])
    undo.remove('t1', ['never-pushed'])
    undo.remove('t2', ['a'])

    expect(undo.pop('t1')).toEqual(['h1'])
    expect(undo.pop('t1')).toEqual(['a'])
    expect(undo.pop('t1')).toBeUndefined()
  })

  it('forgets a track on clear', () => {
    const undo = createUndo()
    undo.push('t1', ['a'])
    undo.clear('t1')
    undo.clear('never-seen')

    expect(undo.pop('t1')).toBeUndefined()
  })
})
