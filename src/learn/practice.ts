import { degreeToMidi } from '../contracts/instruments'
import type { Midi } from '../contracts/types'

const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const noteName = (n: Midi) => names[n % 12] + (Math.floor(n / 12) - 1)

function exercise(title: string, tip: string, degrees: number[], cameraTip: string) {
  return { title, tip, cameraTip, notes: degrees.map((d) => degreeToMidi('C', 'major', d)) }
}

// Untimed technique drills. The practice keyboard shows one octave, starting at middle C.
export const lessons = [
  exercise(
    'Find middle C',
    'Middle C is called C4. Find the pair of black keys and play the white key just to their left.',
    [0],
    'Middle C is C4, the first gold key on the left.',
  ),
  exercise(
    'Play it twice',
    'Tap middle C, lift your finger, then tap the same key again.',
    [0, 0],
    'Flick through C4 twice. Lift above the line between strikes.',
  ),
  exercise(
    'Move one step',
    'Start on C. Move right to the next white key, D, then back to C.',
    [0, 1, 0],
    'Start on C4, move one lane right to D4, then return to C4.',
  ),
  exercise(
    'Skip a key',
    'Play C, skip over D to reach E, then come back. Try your thumb and middle finger.',
    [0, 2, 0],
    'Use your index finger for all three strikes. Skip D4 to reach E4, then return to C4.',
  ),
  exercise(
    'Climb an octave',
    'Follow the white keys from one C to the next. Listen for the same note higher up.',
    [0, 1, 2, 3, 4, 5, 6, 7],
    'Follow the gold key from C4 to C5, one lane at a time.',
  ),
]

export function practice(exercise: (typeof lessons)[number]) {
  let step = 0
  let wrongKeys = 0
  let hint = ''
  function state() {
    return {
      step,
      wrongKeys,
      hint,
      target: exercise.notes[step] as Midi | undefined,
      completed: step === exercise.notes.length,
    }
  }
  function press(note: Midi) {
    const { target } = state()
    if (target === undefined) return state()
    if (note === target) {
      step++
      hint = exercise.notes[step] === note ? 'Lift your finger and play that same key again.' : ''
    } else {
      wrongKeys++
      hint = `That was ${noteName(note)}. Move ${note < target ? 'right' : 'left'} to the marked key, ${noteName(target)}.`
    }
    return state()
  }
  return {
    state,
    press,
    reset() {
      step = 0
      wrongKeys = 0
      hint = ''
      return state()
    },
  }
}
