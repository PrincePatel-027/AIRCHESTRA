// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { InstrumentRack, Studio, Voice } from './contracts/api'
import type { StartMode } from './contracts/types'
import { startAirchestra, startAirchestraSafely } from './main'
import { mountUI as mountUIStub, showStart } from './ui'
import uiSource from './ui/index.ts?raw'
import { createVoice as createVoiceStub } from './voice'

vi.mock('tone', () => ({ setContext: vi.fn() }))

type StartupDependencies = NonNullable<Parameters<typeof startAirchestra>[1]>
type DevicePermission = Parameters<StartupDependencies['getPermissionState']>[0]
type PermissionResult = Awaited<ReturnType<StartupDependencies['getPermissionState']>>

function makeTrack(kind: 'audio' | 'video'): MediaStreamTrack {
  return { kind } as unknown as MediaStreamTrack
}

function makeStream(tracks: MediaStreamTrack[]): MediaStream {
  return {
    getAudioTracks: () => tracks.filter((track) => track.kind === 'audio'),
    getVideoTracks: () => tracks.filter((track) => track.kind === 'video'),
  } as unknown as MediaStream
}

function createHarness(mode: StartMode = 'keyboard') {
  const resume = vi.fn(async () => undefined)
  const ctx = {
    currentTime: 0,
    destination: {} as AudioDestinationNode,
    resume,
  } as unknown as AudioContext
  const rack = {
    context: ctx,
    output: ctx.destination,
  } as unknown as InstrumentRack
  const studio = {} as Studio
  const voice = {} as Voice
  const video = document.createElement('video')
  Object.defineProperty(video, 'play', {
    configurable: true,
    value: vi.fn(async () => undefined),
  })
  Object.defineProperty(video, 'srcObject', {
    configurable: true,
    writable: true,
    value: null,
  })
  const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>(
    async () => {
      throw new DOMException('denied', 'NotAllowedError')
    },
  )
  const getPermissionState = vi.fn<(name: DevicePermission) => Promise<PermissionResult>>(
    async () => 'unknown',
  )
  const createMediaStream = vi.fn<StartupDependencies['createMediaStream']>((tracks) =>
    makeStream(tracks),
  )
  const createVoice = vi.fn<StartupDependencies['createVoice']>(() => voice)
  const mountUI = vi.fn<StartupDependencies['mountUI']>((root, deps) => mountUIStub(root, deps))
  const startVision = vi.fn<StartupDependencies['startVision']>(() => () => undefined)
  const createAudioContext = vi.fn<StartupDependencies['createAudioContext']>(() => ctx)
  const setToneContext = vi.fn<StartupDependencies['setToneContext']>()

  const dependencies: StartupDependencies = {
    showStart: vi.fn(async () => mode),
    createAudioContext,
    setToneContext,
    getPermissionState,
    getUserMedia,
    createMediaStream,
    createVideoElement: vi.fn(() => video),
    startSound: vi.fn(async () => rack),
    createInstruments: vi.fn(async () => rack),
    createStudio: vi.fn(() => studio),
    createVoice,
    startVision,
    mountUI,
    startBench: vi.fn(),
    benchEnabled: vi.fn(() => false),
  }

  return {
    dependencies,
    ctx,
    resume,
    rack,
    studio,
    voice,
    video,
    getUserMedia,
    getPermissionState,
    createMediaStream,
    createVoice,
    mountUI,
    startVision,
    createAudioContext,
    setToneContext,
  }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('voice stub', () => {
  it('keeps the granted microphone stream referenced for its lifetime', () => {
    const getAudioTracks = vi.fn(() => [makeTrack('audio')])
    const mic = { getAudioTracks } as unknown as MediaStream
    const voice = createVoiceStub({} as AudioContext, mic)

    expect(voice.level()).toBe(0)
    expect(getAudioTracks).toHaveBeenCalledTimes(1)
  })
})

describe('mountUI lifetime ownership', () => {
  it('retains the voice dependency in a module-level page owner', () => {
    const root = document.createElement('div')
    const harness = createHarness('keyboard')

    mountUIStub(root, {
      ctx: harness.ctx,
      studio: harness.studio,
      voice: harness.voice,
      media: { camera: false, mic: true },
    })

    expect(uiSource).toContain('let mountedDependencies:')
    expect(uiSource).toContain('mountedDependencies = deps')
    expect(uiSource).not.toContain('void deps.voice')
  })
})

describe('showStart', () => {
  it('shows the fixed privacy copy and does not resolve for the storage explanation', async () => {
    const root = document.createElement('div')
    const choice = showStart(root)
    let resolved = false
    void choice.then(() => {
      resolved = true
    })

    expect(root.textContent).toContain(
      'Play instruments in the air, with your hands and your voice.',
    )
    expect(root.textContent).toContain(
      'Camera images and hand positions are processed on this computer',
    )
    expect(root.textContent).toContain('Use the keyboard instead')
    expect(root.textContent).toContain('What is stored')

    root.querySelector<HTMLButtonElement>('[data-storage-details]')?.click()
    await Promise.resolve()

    expect(resolved).toBe(false)
    expect(root.querySelector<HTMLElement>('[data-storage-panel]')?.hidden).toBe(false)

    root.querySelector<HTMLButtonElement>('[data-start-mode="keyboard"]')?.click()
    await expect(choice).resolves.toBe('keyboard')
  })

  it('resolves device mode only when Start playing is clicked', async () => {
    const root = document.createElement('div')
    const choice = showStart(root)
    let resolved = false
    void choice.then(() => {
      resolved = true
    })

    await Promise.resolve()
    expect(resolved).toBe(false)

    root.querySelector<HTMLButtonElement>('[data-start-mode="devices"]')?.click()
    await expect(choice).resolves.toBe('devices')
  })
})

describe('startAirchestra media wiring', () => {
  it('reports a rejected startup promise on the page and in the console', async () => {
    const root = document.createElement('div')
    const harness = createHarness('keyboard')
    const error = new Error('sound failed')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    harness.dependencies.startSound = vi.fn(async () => {
      throw error
    })

    await startAirchestraSafely(root, harness.dependencies)

    expect(consoleError).toHaveBeenCalledWith('Airchestra startup failed', error)
    expect(root.querySelector('[data-startup-error]')?.textContent).toBe(
      'Airchestra could not start. Check the console and try again.',
    )
    expect(harness.mountUI).not.toHaveBeenCalled()
  })

  it('makes no media or audio call before a start choice', async () => {
    const root = document.createElement('div')
    const harness = createHarness()
    let choose!: (mode: StartMode) => void
    harness.dependencies.showStart = vi.fn(
      () =>
        new Promise<StartMode>((resolve) => {
          choose = resolve
        }),
    )

    const startup = startAirchestra(root, harness.dependencies)
    await Promise.resolve()

    expect(harness.getUserMedia).not.toHaveBeenCalled()
    expect(harness.createAudioContext).not.toHaveBeenCalled()

    choose('keyboard')
    await startup
  })

  it('makes no device or permission request in keyboard mode', async () => {
    const root = document.createElement('div')
    const harness = createHarness('keyboard')

    await startAirchestra(root, harness.dependencies)

    expect(harness.getPermissionState).not.toHaveBeenCalled()
    expect(harness.getUserMedia).not.toHaveBeenCalled()
    expect(harness.mountUI).toHaveBeenCalledWith(root, {
      ctx: harness.ctx,
      studio: harness.studio,
      voice: harness.voice,
      media: { camera: false, mic: false },
    })
  })

  it('replaces the start choices with keyboard-mode status after selection', async () => {
    const root = document.createElement('div')
    const harness = createHarness('keyboard')
    harness.dependencies.showStart = showStart

    const startup = startAirchestra(root, harness.dependencies)
    expect(root.querySelector('[data-start-mode="devices"]')).not.toBeNull()
    expect(root.querySelector('[data-start-mode="keyboard"]')).not.toBeNull()

    root.querySelector<HTMLButtonElement>('[data-start-mode="keyboard"]')?.click()
    await startup

    expect(root.querySelector('[data-start-mode="devices"]')).toBeNull()
    expect(root.querySelector('[data-start-mode="keyboard"]')).toBeNull()
    expect(root.querySelector('[data-studio-status]')?.textContent).toContain(
      'Started in keyboard mode',
    )
    expect(root.querySelector('[data-studio-status]')?.textContent).toContain('Camera: off')
    expect(root.querySelector('[data-studio-status]')?.textContent).toContain('Microphone: off')
  })

  it('requests camera and microphone separately with the contracted constraints', async () => {
    const root = document.createElement('div')
    const harness = createHarness('devices')
    const camera = makeStream([makeTrack('video')])
    const microphone = makeStream([makeTrack('audio')])
    harness.getUserMedia.mockImplementation(async (constraints) =>
      constraints.video ? camera : microphone,
    )

    await startAirchestra(root, harness.dependencies)

    expect(harness.getUserMedia).toHaveBeenCalledTimes(2)
    expect(harness.getUserMedia).toHaveBeenCalledWith({
      video: { width: 640, height: 480, frameRate: { ideal: 60 } },
    })
    expect(harness.getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    expect(harness.mountUI.mock.calls[0][1].media).toEqual({ camera: true, mic: true })
    expect(root.querySelector('[data-studio-status]')?.textContent).toContain(
      'Started in devices mode',
    )
    expect(root.querySelector('[data-studio-status]')?.textContent).toContain('Camera: on')
    expect(root.querySelector('[data-studio-status]')?.textContent).toContain('Microphone: on')
  })

  it('retries an overconstrained camera exactly once with basic video constraints', async () => {
    const root = document.createElement('div')
    const harness = createHarness('devices')
    const camera = makeStream([makeTrack('video')])
    const microphone = makeStream([makeTrack('audio')])
    let cameraAttempts = 0
    harness.getUserMedia.mockImplementation(async (constraints) => {
      if (constraints.video) {
        cameraAttempts += 1
        if (cameraAttempts === 1) {
          throw new DOMException('camera constraints unavailable', 'OverconstrainedError')
        }
        return camera
      }
      return microphone
    })

    await startAirchestra(root, harness.dependencies)

    expect(cameraAttempts).toBe(2)
    expect(harness.getUserMedia).toHaveBeenCalledTimes(3)
    expect(harness.getUserMedia).toHaveBeenCalledWith({ video: true })
    expect(harness.mountUI.mock.calls[0][1].media).toEqual({ camera: true, mic: true })
  })

  it('does not retry a camera NotAllowedError', async () => {
    const root = document.createElement('div')
    const harness = createHarness('devices')
    const microphone = makeStream([makeTrack('audio')])
    harness.getUserMedia.mockImplementation(async (constraints) => {
      if (constraints.video) throw new DOMException('camera denied', 'NotAllowedError')
      return microphone
    })

    await startAirchestra(root, harness.dependencies)

    expect(harness.getUserMedia).toHaveBeenCalledTimes(2)
    expect(harness.getUserMedia).not.toHaveBeenCalledWith({ video: true })
    expect(harness.mountUI.mock.calls[0][1].media).toEqual({ camera: false, mic: true })
  })

  it('keeps the microphone when the camera request is refused', async () => {
    const root = document.createElement('div')
    const harness = createHarness('devices')
    const microphone = makeStream([makeTrack('audio')])
    harness.getUserMedia.mockImplementation(async (constraints) => {
      if (constraints.video) throw new DOMException('camera denied', 'NotAllowedError')
      return microphone
    })

    await startAirchestra(root, harness.dependencies)

    expect(harness.getUserMedia).toHaveBeenCalledTimes(2)
    expect(harness.startVision).not.toHaveBeenCalled()
    expect(harness.createVoice.mock.calls[0][1].getAudioTracks()).toHaveLength(1)
    expect(harness.mountUI.mock.calls[0][1].media).toEqual({ camera: false, mic: true })
  })

  it('keeps the camera and passes an empty stream to voice when the microphone is refused', async () => {
    const root = document.createElement('div')
    const harness = createHarness('devices')
    const camera = makeStream([makeTrack('video')])
    harness.getUserMedia.mockImplementation(async (constraints) => {
      if (constraints.audio) throw new DOMException('microphone denied', 'NotAllowedError')
      return camera
    })

    await startAirchestra(root, harness.dependencies)

    expect(harness.getUserMedia).toHaveBeenCalledTimes(2)
    expect(harness.startVision).toHaveBeenCalledWith(harness.video, harness.ctx)
    expect(harness.createVoice.mock.calls[0][1].getAudioTracks()).toHaveLength(0)
    expect(harness.mountUI.mock.calls[0][1].media).toEqual({ camera: true, mic: false })
  })

  it('shows video in the DOM only when a camera was granted', async () => {
    const cameraRoot = document.createElement('div')
    const cameraHarness = createHarness('devices')
    const camera = makeStream([makeTrack('video')])
    cameraHarness.getUserMedia.mockImplementation(async (constraints) => {
      if (constraints.video) return camera
      throw new DOMException('microphone denied', 'NotAllowedError')
    })

    await startAirchestra(cameraRoot, cameraHarness.dependencies)

    expect(cameraRoot.querySelector('video[data-camera-preview]')).toBe(cameraHarness.video)

    const deniedRoot = document.createElement('div')
    const deniedHarness = createHarness('devices')
    await startAirchestra(deniedRoot, deniedHarness.dependencies)

    expect(deniedRoot.querySelector('video[data-camera-preview]')).toBeNull()
  })

  it('continues safely when both device requests are refused', async () => {
    const root = document.createElement('div')
    const harness = createHarness('devices')

    await startAirchestra(root, harness.dependencies)

    expect(harness.getUserMedia).toHaveBeenCalledTimes(2)
    expect(harness.startVision).not.toHaveBeenCalled()
    expect(harness.createVoice.mock.calls[0][1].getAudioTracks()).toHaveLength(0)
    expect(harness.mountUI.mock.calls[0][1].media).toEqual({ camera: false, mic: false })
  })

  it('does not automatically request a refused device again', async () => {
    const root = document.createElement('div')
    const harness = createHarness('devices')

    await startAirchestra(root, harness.dependencies)
    await Promise.resolve()

    expect(harness.getUserMedia).toHaveBeenCalledTimes(2)
  })

  it('skips a device already known to be denied and treats unknown as requestable', async () => {
    const root = document.createElement('div')
    const harness = createHarness('devices')
    const microphone = makeStream([makeTrack('audio')])
    harness.getPermissionState.mockImplementation(async (name) =>
      name === 'camera' ? 'denied' : 'unknown',
    )
    harness.getUserMedia.mockResolvedValue(microphone)

    await startAirchestra(root, harness.dependencies)

    expect(harness.getUserMedia).toHaveBeenCalledTimes(1)
    expect(harness.getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    expect(harness.mountUI.mock.calls[0][1].media).toEqual({ camera: false, mic: true })
  })
})
