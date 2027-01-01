import { degreeToMidi, INSTRUMENTS } from '../contracts/instruments'
import { noteName } from './practice'

export const letters = 'ASDFGHJK'
export function cameraOctave(short = false) {
  const width = short ? 0.065 : 0.095
  const left = (1 - width * letters.length) / 2
  return INSTRUMENTS.keys.lines.slice(0, letters.length).map((line, i) => ({
    ...line,
    x0: left + i * width,
    x1: left + (i + 1) * width,
    y: 0.6,
    note: degreeToMidi('C', 'major', i),
  }))
}
export const octave = cameraOctave()
export function letter(midi: number) {
  return letters[octave.findIndex((line) => line.note === midi)]
}
export function cueFor(midi: number) {
  const key = letter(midi)
  return key ? key + ' · ' + noteName(midi) : noteName(midi)
}
