import { degreeToMidi } from '../contracts/instruments'
import type { Midi, NoteEvent } from '../contracts/types'

const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const noteName = (n: Midi) => names[n % 12] + (Math.floor(n / 12) - 1)

function exercise(title: string, tip: string, degrees: number[]) {
  return { title, tip, notes: degrees.map((d) => degreeToMidi('C', 'major', d)) }
}

// Untimed technique drills. The practice keyboard shows one octave, starting at middle C.
export const lessons = [
  exercise(
    'Find middle C',
    'Middle C is called C4. Find the pair of black keys and play the white key just to their left.',
    [0],
  ),
  exercise('Play it twice', 'Tap middle C, lift your finger, then tap the same key again.', [0, 0]),
  exercise(
    'Move one step',
    'Start on C. Move right to the next white key, D, then back to C.',
    [0, 1, 0],
  ),
  exercise(
    'Skip a key',
    'Play C, skip over D to reach E, then come back. Try your thumb and middle finger.',
    [0, 2, 0],
  ),
  exercise(
    'Climb an octave',
    'Follow the white keys from one C to the next. Listen for the same note higher up.',
    [0, 1, 2, 3, 4, 5, 6, 7],
  ),
]

export function practice(exercise: (typeof lessons)[number]) {
  let step = 0
  let retries = 0
  let hint = ''
  let paused = false
  const seen = new Set<string>()
  function state() {
    return {
      step,
      retries,
      hint,
      paused,
      target: exercise.notes[step] as Midi | undefined,
      completed: step === exercise.notes.length,
    }
  }
  function press(note: Midi) {
    const { target } = state()
    if (target === undefined || paused) return state()
    if (note === target) {
      step++
      hint = exercise.notes[step] === note ? 'Lift your finger and play that same key again.' : ''
    } else {
      retries++
      hint = `That was ${noteName(note)}. Move ${note < target ? 'right' : 'left'} to the marked key, ${noteName(target)}.`
    }
    return state()
  }
  return {
    state,
    press,
    reset() {
      step = 0
      retries = 0
      hint = ''
      seen.clear()
      return state()
    },
    tracking(visible: boolean) {
      paused = !visible
      return state()
    },
    // A future host must supply confirmed gestures. Never grade a prediction on arrival.
    input(event: NoteEvent) {
      if (
        event.instrument !== 'keys' ||
        (event.source !== 'keyboard' && event.source !== 'gesture') ||
        event.predicted ||
        seen.has(event.id) ||
        state().completed
      )
        return state()
      seen.add(event.id)
      return press(event.note)
    },
  }
}
