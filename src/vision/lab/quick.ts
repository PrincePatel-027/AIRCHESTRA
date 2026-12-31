import type { PlayableInstrumentId } from '../../contracts/types'

type Step = { value: number; label: string }

export function quickCheck(instrument: PlayableInstrumentId, targets: Step[]) {
  const manual = instrument === 'guitar' || instrument === 'theremin'
  const steps =
    instrument === 'theremin'
      ? [
          { value: 0, label: 'Move toward the right antenna. Does the pitch rise?' },
          { value: 1, label: 'Lift your left hand. Does the volume rise?' },
          { value: 2, label: 'Leave the pitch area. Does the sound stop?' },
        ]
      : targets
  let index = 0
  let held: string | undefined
  const skipped: string[] = []
  function advance(skip = false) {
    if (!steps[index]) return
    if (skip) skipped.push(steps[index].label)
    held = undefined
    index++
  }
  return {
    press(id: string, note: number) {
      if (manual || held !== undefined || note !== steps[index]?.value) return
      if (instrument === 'keys') held = id
      else advance()
    },
    release(id: string, cancelled = false) {
      if (held !== id) return
      if (cancelled) held = undefined
      else advance()
    },
    skip: () => advance(true),
    confirm: () => {
      if (manual) advance()
    },
    view() {
      const step = steps[index]
      if (!step)
        return {
          done: true,
          manual,
          message:
            `${index - skipped.length} of ${index} ${manual ? 'confirmed' : 'detected'}.` +
            (skipped.length ? ' Skipped — ' + skipped.join(', ') : ''),
        }
      const action =
        instrument === 'keys'
          ? held
            ? 'Lift your finger'
            : 'Play ' + step.label + ' with your finger'
          : instrument === 'guitar'
            ? 'Hold ' + step.label + ' on the left. Strum all six strings. Sound right?'
            : instrument === 'theremin'
              ? step.label
              : instrument === 'sitar'
                ? 'Pluck once — ' + step.label
                : instrument === 'tabla'
                  ? 'Strike ' + step.label + ' with your hand'
                  : 'Strike ' + step.label + ' with a stick tip'
      return {
        done: false,
        manual,
        target: step.value,
        message: `${index + 1} of ${steps.length} · ${action}`,
      }
    },
  }
}
