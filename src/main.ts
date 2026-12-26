import * as Tone from 'tone'

import { startBench } from '../bench'
import { CAMERA_HEIGHT, CAMERA_WIDTH, SAMPLE_RATE, TARGET_FPS } from './contracts/constants'
import type { CreateInstruments, InstrumentRack, Studio, Voice } from './contracts/api'
import type { StartMode } from './contracts/types'
import { startSound, createInstruments } from './sound'
import { createStudio } from './studio'
import { mountUI, showStart } from './ui'
import { startVision } from './vision'
import { createVoice } from './voice'

type DevicePermission = 'camera' | 'microphone'
type PermissionResult = PermissionState | 'unknown'

interface StartupDependencies {
  showStart(root: HTMLElement): Promise<StartMode>
  createAudioContext(): AudioContext
  setToneContext(ctx: AudioContext): void
  getPermissionState(name: DevicePermission): Promise<PermissionResult>
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>
  createMediaStream(tracks: MediaStreamTrack[]): MediaStream
  createVideoElement(): HTMLVideoElement
  startSound(ctx: AudioContext): Promise<InstrumentRack>
  createInstruments: CreateInstruments
  createStudio(
    ctx: AudioContext,
    sound: { rack: InstrumentRack; createInstruments: CreateInstruments },
  ): Studio
  createVoice(ctx: AudioContext, mic: MediaStream): Voice
  startVision(video: HTMLVideoElement, ctx: AudioContext): () => void
  mountUI(
    root: HTMLElement,
    deps: {
      ctx: AudioContext
      studio: Studio
      voice: Voice
      media: { camera: boolean; mic: boolean }
    },
  ): void
  startBench(ctx: AudioContext): void
  benchEnabled(): boolean
}

async function getPermissionState(name: DevicePermission): Promise<PermissionResult> {
  if (!navigator.permissions?.query) return 'unknown'

  try {
    const status = await navigator.permissions.query({ name: name as PermissionName })
    return status.state
  } catch {
    return 'unknown'
  }
}

const defaultDependencies: StartupDependencies = {
  showStart,
  createAudioContext: () =>
    new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' }),
  setToneContext: (ctx) => Tone.setContext(ctx),
  getPermissionState,
  getUserMedia: (constraints) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      return Promise.reject(new Error('getUserMedia is unavailable'))
    }
    return navigator.mediaDevices.getUserMedia(constraints)
  },
  createMediaStream: (tracks) => new MediaStream(tracks),
  createVideoElement: () => document.createElement('video'),
  startSound,
  createInstruments,
  createStudio,
  createVoice,
  startVision,
  mountUI,
  startBench,
  benchEnabled: () => new URLSearchParams(window.location.search).has('bench'),
}

async function requestDevice(
  dependencies: StartupDependencies,
  name: DevicePermission,
  constraints: MediaStreamConstraints,
): Promise<MediaStream | undefined> {
  if ((await dependencies.getPermissionState(name)) === 'denied') return undefined

  try {
    return await dependencies.getUserMedia(constraints)
  } catch (error) {
    if (
      name === 'camera' &&
      error instanceof DOMException &&
      error.name === 'OverconstrainedError'
    ) {
      try {
        return await dependencies.getUserMedia({ video: true })
      } catch {
        return undefined
      }
    }
    return undefined
  }
}

export function reportStartupError(root: HTMLElement, error: unknown): void {
  console.error('Airchestra startup failed', error)
  const existing = root.querySelector<HTMLElement>('[data-startup-error]')
  const message = existing ?? document.createElement('p')
  message.dataset.startupError = ''
  message.setAttribute('role', 'alert')
  message.textContent = 'Airchestra could not start. Check the console and try again.'
  if (!existing) root.append(message)
}

export function installUnhandledRejectionHandler(root: HTMLElement): () => void {
  const handler = (event: PromiseRejectionEvent) => {
    event.preventDefault()
    reportStartupError(root, event.reason)
  }
  window.addEventListener('unhandledrejection', handler)
  return () => window.removeEventListener('unhandledrejection', handler)
}

export async function startAirchestraSafely(
  root: HTMLElement,
  dependencies: StartupDependencies = defaultDependencies,
): Promise<void> {
  try {
    await startAirchestra(root, dependencies)
  } catch (error) {
    reportStartupError(root, error)
  }
}

export async function startAirchestra(
  root: HTMLElement,
  dependencies: StartupDependencies = defaultDependencies,
): Promise<void> {
  const mode = await dependencies.showStart(root)
  root.dataset.startMode = mode
  const ctx = dependencies.createAudioContext()
  dependencies.setToneContext(ctx)
  await ctx.resume()

  let cameraStream: MediaStream | undefined
  let micStream: MediaStream | undefined

  if (mode === 'devices') {
    ;[cameraStream, micStream] = await Promise.all([
      requestDevice(dependencies, 'camera', {
        video: {
          width: CAMERA_WIDTH,
          height: CAMERA_HEIGHT,
          frameRate: { ideal: TARGET_FPS },
        },
      }),
      requestDevice(dependencies, 'microphone', {
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      }),
    ])
  }

  const cameraTracks = cameraStream?.getVideoTracks() ?? []
  const micTracks = micStream?.getAudioTracks() ?? []
  const media = { camera: cameraTracks.length > 0, mic: micTracks.length > 0 }
  const video = dependencies.createVideoElement()

  if (media.camera && cameraStream) {
    video.dataset.cameraPreview = ''
    video.autoplay = true
    video.muted = true
    video.playsInline = true
    video.srcObject = cameraStream
    root.append(video)
    await video.play().catch(() => undefined)
  }

  const rack = await dependencies.startSound(ctx)
  const studio = dependencies.createStudio(ctx, {
    rack,
    createInstruments: dependencies.createInstruments,
  })
  const voice = dependencies.createVoice(ctx, dependencies.createMediaStream(micTracks))

  if (media.camera) dependencies.startVision(video, ctx)
  dependencies.mountUI(root, { ctx, studio, voice, media })
  if (dependencies.benchEnabled()) dependencies.startBench(ctx)
}

if (typeof document !== 'undefined') {
  const root = document.querySelector<HTMLElement>('#app')
  if (root) {
    installUnhandledRejectionHandler(root)
    void startAirchestraSafely(root)
  }
}
