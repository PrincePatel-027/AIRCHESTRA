import { degreeToMidi } from '../contracts/instruments'

// Original two-phrase exercises. Each entry is a C major scale degree, one per beat.
export const pieces = [
  { title: 'Paper Lanterns', degrees: [0, 2, 1, 2, 4, 3, 2, 0, 1, 3, 2, 4, 5, 4, 1, 0] },
  { title: 'Night Ferry', degrees: [5, 2, 4, 2, 5, 6, 4, 2, 3, 1, 3, 5, 4, 2, 1, 0] },
  { title: 'Kite Race', degrees: [2, 4, 7, 6, 4, 5, 3, 1, 2, 5, 7, 4, 6, 3, 1, 0] },
]
export function phrase(piece: (typeof pieces)[number], part: number) {
  const notes = piece.degrees.map((d) => degreeToMidi('C', 'major', d))
  return part === 0 ? notes : notes.slice((part - 1) * 8, part * 8)
}

export function attempt(notes: number[], start: number, bpm: number) {
  const beat = 60 / bpm
  const used = new Set<number>()
  let pitch = 0,
    timing = 0,
    extras = 0
  return {
    beat,
    start,
    notes,
    press(note: number, time: number) {
      const position = (time - start) / beat
      // A late strike can still belong to the preceding note. Match pitch first,
      // then measure time against that same slot. Never award two hits per slot.
      const epsilon = 1e-8
      if (position < -0.5 || position > notes.length + epsilon) return
      const nearest = Math.round(position)
      if (used.has(nearest) && notes[nearest] === note) {
        extras++
        return 'Extra tap'
      }
      let i = nearest
      let best = Infinity
      for (
        let j = Math.max(0, Math.floor(position) - 1);
        j <= Math.min(notes.length - 1, Math.ceil(position));
        j++
      ) {
        if (notes[j] !== note || used.has(j)) continue
        const distance = Math.abs(position - j)
        // Only a late press may reach a whole beat. An upcoming note must be within
        // half a beat, or a wrong key that matches the next note would count as early.
        if (j - position > 0.5 + epsilon || distance > 1 + epsilon || distance >= best - epsilon)
          continue
        i = j
        best = distance
      }
      if (i >= notes.length) return
      if (used.has(i)) {
        extras++
        return 'Extra tap'
      }
      used.add(i)
      const offset = (position - i) * beat
      const accurate = Math.abs(offset) <= Math.min(0.15, beat * 0.22)
      if (accurate) timing++
      if (note !== notes[i]) return 'Wrong key'
      pitch++
      return accurate ? 'On beat' : offset < 0 ? 'Early' : 'Late'
    },
    result: () => ({ pitch, timing, total: notes.length, extras }),
  }
}

export function guided(notes: number[]) {
  let step = 0,
    wrong = 0
  return {
    press(note: number) {
      const correct = notes[step] === note
      if (correct) step++
      else if (step < notes.length) wrong++
      return { step, correct }
    },
    mistakes: () => wrong,
  }
}
