export interface StudioUndo {
  push(trackId: string, noteIds: readonly string[]): void
  pop(trackId: string): string[] | undefined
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

    clear(trackId) {
      stacks.delete(trackId)
    },
  }
}
