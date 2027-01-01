import { perfToAudio } from '../contracts/clock'

// Treat a held piano key as one onset. detail=0 is non-pointer activation.
export function bindScreenKey(
  key: HTMLButtonElement,
  clock: () => AudioContext,
  grade: (time: number) => void,
) {
  function press(event: Event) {
    grade(perfToAudio(clock(), event.timeStamp))
  }
  key.onpointerdown = (event) => {
    if (event.button === 0) press(event)
  }
  key.onclick = (event) => {
    if (event.detail === 0) press(event)
  }
  key.onkeydown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    if (!event.repeat) press(event)
  }
}
