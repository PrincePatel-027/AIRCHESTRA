// L0 stub, replaced by L6
import type { Studio, Voice } from '../contracts/api'
import type { StartMode } from '../contracts/types'
import { startKeyboard, type KeyboardHandle } from './keyboard'

let keyboard: KeyboardHandle | undefined

let mountedDependencies:
  | {
      ctx: AudioContext
      studio: Studio
      voice: Voice
      media: { camera: boolean; mic: boolean }
    }
  | undefined

export function showStart(root: HTMLElement): Promise<StartMode> {
  root.innerHTML = `
    <main data-start-screen aria-labelledby="airchestra-title">
      <h1 id="airchestra-title">Airchestra</h1>
      <h2>Play instruments in the air, with your hands and your voice.</h2>
      <p>Airchestra uses your <strong>camera</strong> to see where your hands are, and your <strong>microphone</strong> to hear you hum, beatbox and sing.</p>
      <ul>
        <li>Camera images and hand positions are processed on this computer and are not uploaded.</li>
        <li>Your microphone audio and projects stay in this browser by default.</li>
        <li><strong>Lyrics help</strong> is optional. When you choose it, the selected vocal take and its transcript are sent to Airchestra's service and, in live mode, to Groq for transcription and suggestions. Its retention policy is not verified here. A configured availability check sends no audio or text. You can skip Lyrics help; everything else works without it.</li>
        <li>A video export includes the camera picture in a local file you download.</li>
      </ul>
      <button type="button" data-start-mode="devices">Start playing</button>
      <button type="button" data-start-mode="keyboard">Use the keyboard instead</button>
      <button type="button" data-storage-details>What is stored</button>
      <p>Start playing may request your camera and microphone separately. Allow or refuse either. Use the keyboard instead starts without requesting either device. Without a camera you can play instruments and export audio; without a microphone voice features are off.</p>
      <p><small>Works in Chrome and Brave on a computer. Sound starts on your click, because browsers do not allow sound before one.</small></p>
      <section data-storage-panel hidden>
        <h2>What is stored</h2>
        <p>Airchestra stores your projects in this browser: the name, tempo, key, the notes you played, and any singing you recorded, including the uncorrected take. There is no account or cloud project backup. Only the selected take and transcript can be sent by the optional Lyrics help action described above. Deleting a project removes its local saved record; clearing this site's data in your browser removes all of them. Exported files are saved only where your browser puts downloads.</p>
      </section>
    </main>
  `

  const devicesButton = root.querySelector<HTMLButtonElement>('[data-start-mode="devices"]')
  const keyboardButton = root.querySelector<HTMLButtonElement>('[data-start-mode="keyboard"]')
  const storageButton = root.querySelector<HTMLButtonElement>('[data-storage-details]')
  const storagePanel = root.querySelector<HTMLElement>('[data-storage-panel]')

  if (!devicesButton || !keyboardButton || !storageButton || !storagePanel) {
    throw new Error('L0 start screen did not render its required controls')
  }

  storageButton.addEventListener('click', () => {
    storagePanel.hidden = false
  })

  return new Promise((resolve) => {
    const finish = (mode: StartMode) => {
      devicesButton.removeEventListener('click', chooseDevices)
      keyboardButton.removeEventListener('click', chooseKeyboard)
      resolve(mode)
    }
    const chooseDevices = () => finish('devices')
    const chooseKeyboard = () => finish('keyboard')

    devicesButton.addEventListener('click', chooseDevices)
    keyboardButton.addEventListener('click', chooseKeyboard)
  })
}

export function mountUI(
  root: HTMLElement,
  deps: {
    ctx: AudioContext
    studio: Studio
    voice: Voice
    media: { camera: boolean; mic: boolean }
  },
): void {
  // Retain the wired dependencies for the page lifetime so the mic stream stays alive.
  mountedDependencies = deps
  const retainedDependencies = mountedDependencies
  const mode = root.dataset.startMode === 'devices' ? 'devices' : 'keyboard'
  root.querySelector('[data-start-screen]')?.remove()
  root.querySelector('[data-studio-status]')?.remove()

  const status = document.createElement('main')
  status.dataset.studioStatus = ''
  status.innerHTML = `
    <h1>Airchestra</h1>
    <p>Started in ${mode} mode</p>
    <p>Camera: ${retainedDependencies.media.camera ? 'on' : 'off'}</p>
    <p>Microphone: ${retainedDependencies.media.mic ? 'on' : 'off'}</p>
  `
  root.append(status)

  // L6.4 keyboard fallback (non-visual): one handle for the page lifetime, so a remount keeps the
  // selected instrument and adds no second listener set. A hidden tab releases held keys.
  if (!keyboard) {
    const handle = startKeyboard({ ctx: retainedDependencies.ctx, target: window })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) handle.releaseAll(performance.now())
    })
    keyboard = handle
  }

  void retainedDependencies.ctx
  void retainedDependencies.studio
  void retainedDependencies.voice
}
