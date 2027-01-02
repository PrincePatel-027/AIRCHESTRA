export interface StudioUndo {
  push(trackId: string, noteIds: readonly string[]): void
  pop(trackId: string): string[] | undefined
  /** Takes out the newest take with exactly these ids, wherever it is in the stack. */
  remove(trackId: string, noteIds: readonly string[]): void
  clear(trackId: string): void
}

/** Per track, a stack of takes. A take is the ids of the notes one recording pass or one
 *  addNotes call added (TECH_SPEC 9.3). */
export function createUndo(): StudioUndo {
  const stacks = new Map<string, string[][]>()

  return {
    push(trackId, noteIds) {
      if (noteIds.length === 0) return
      stacks.set(trackId, [...(stacks.get(trackId) ?? []), [...noteIds]])
    },

    pop(trackId) {
      const stack = stacks.get(trackId)
      return stack?.pop()
    },

    remove(trackId, noteIds) {
      const stack = stacks.get(trackId) ?? []
      const same = (take: string[]) =>
        take.length === noteIds.length && take.every((id, i) => id === noteIds[i])
      for (let i = stack.length - 1; i >= 0; i--) {
        if (same(stack[i] ?? [])) {
          stack.splice(i, 1)
          return
        }
      }
    },

    clear(trackId) {
      stacks.delete(trackId)
    },
  }
}
