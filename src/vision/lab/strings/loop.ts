import workletUrl from './loop.worklet.ts?worker&url'
import {
  lengths,
  maxLayers,
  type Action,
  type Command,
  type Message,
  type Status,
  type Marker,
} from './tape'
import type { instrument } from './sound'
import { pack, type Layer, type Loaded } from './projects'
import { wavDownload } from './save'
import { mixer } from './mixer'
import { levels } from './mix'
import { defaults, barOptions, period } from './rhythm'
import { transport } from './transport'

const get = (id: string) => document.getElementById(id)!
const button = (id: string) => get(id) as HTMLButtonElement
const label = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) el.textContent = text
}
export function loopPedal(
  audio: ReturnType<typeof instrument>,
  echo: (strike: Marker) => void,
  notify: (message: string) => void,
  edited: () => void,
) {
  const wav = wavDownload(notify)
  const panel = get('loop'),
    record = button('record'),
    pause = button('loop-play'),
    undo = button('loop-undo')
  const duration = get('length') as HTMLSelectElement
  const meter = get('meter') as HTMLCanvasElement
  const g = meter.getContext('2d')!
  for (const seconds of lengths) duration.add(new Option(seconds + ' s', String(seconds)))
  duration.value = String(lengths.at(-1))
  let state: Status | undefined,
    context: AudioContext | undefined,
    node: AudioWorkletNode | undefined
  let sending = false
  let session = 0
  let layers: Layer[] = []
  let queued: Loaded | undefined
  const desk = mixer((index, mix, commit) => {
    if (!layers[index]) return
    layers[index] = { ...layers[index], mix }
    send({ adjust: index, mix })
    if (commit) edited()
  }, remove)
  const timing = transport(
    duration,
    (rhythm) => {
      send({ rhythm })
      if (state?.layers && rhythm.sync && context)
        state = { ...state, length: period(context.sampleRate, rhythm) }
      edited()
    },
    desk.close,
  )
  button('mix').addEventListener('click', timing.close)
  function remove(index: number) {
    if (
      !node ||
      !state ||
      sending ||
      (state.mode !== 'playing' && state.mode !== 'paused') ||
      !layers[index]
    )
      return
    // Commands and subsequent fader changes share one ordered worklet port.
    send({ remove: index })
    layers.splice(index, 1)
    desk.sync(layers, index)
    edited()
  }
  function install() {
    if (!node) return
    const restore = queued?.takes ?? []
    node.port.postMessage(
      { session, restore, rhythm: timing.settings, peaks: queued?.peaks ?? [] },
      restore.map((t) => t.samples.buffer),
    )
    queued = undefined
  }
  function paint(s: Status) {
    const { width, height } = meter
    const recording = s.mode === 'recording'
    const progress = (recording ? s.written : s.cursor) / s.length
    const cursor = width * progress
    g.clearRect(0, 0, width, height)
    const step = width / s.peaks.length
    const ink = recording ? '#ff8590' : '#9ef3dd'
    for (let i = 0; i < s.peaks.length; i++) {
      const j = recording
        ? (i +
            Math.round(
              (((s.cursor - s.written + s.length) % s.length) / s.length) * s.peaks.length,
            )) %
          s.peaks.length
        : i
      const h = 5 + Math.min(1, s.peaks[j] * 4) * (height - 14)
      g.fillStyle = i * step <= cursor ? ink : '#9a9fb79c'
      g.fillRect(i * step, (height - h) / 2, step * 0.62, h)
    }
    g.fillStyle = '#ff7849'
    g.fillRect(cursor, 0, 3, height)
  }
  function update(s: Status) {
    const pos = s.mode === 'recording' ? s.written : s.cursor
    const seconds = pos / (context?.sampleRate || 1)
    label(get('time'), '00:' + seconds.toFixed(1).padStart(4, '0'))
    get('timeline').style.setProperty('--pos', (s.length ? (pos / s.length) * 100 : 0) + '%')

    if (s.layers < layers.length) {
      layers.length = s.layers
      desk.sync(layers, s.layers)
      edited()
    }
    timing.update(s)
    desk.monitor(s)
    const previous = state
    state = s
    const armed = s.mode === 'armed',
      recording = s.mode === 'recording',
      paused = s.mode === 'paused'
    // An older playhead report can still be in flight when Record is clicked.
    const acknowledged = previous?.mode === 'armed' || previous?.mode === 'recording'
    if (acknowledged && !armed && !recording && sending) {
      audio.capture()
      sending = false
    }
    if (s.mode === previous?.mode && previous.layers === s.layers) {
      if (recording)
        label(get('take'), ((s.length - s.written) / context!.sampleRate).toFixed(1) + ' s')
      if (!meter.hidden) paint(s)
      return
    }
    panel.dataset.mode = s.mode
    wav.update(s)
    const caption = armed ? 'Cancel' : recording ? 'Finish' : s.layers ? 'Add layer' : 'Record loop'
    label(get('loop-action'), caption)
    record.title = caption + ' (L)'
    record.hidden = paused || s.layers >= maxLayers
    duration.hidden = !!s.layers || armed || recording
    meter.hidden = !recording && !s.layers
    pause.hidden = armed || recording || !s.layers
    const playLabel = paused ? 'Resume loop' : 'Pause loop'
    pause.title = playLabel + ' (Space)'
    pause.setAttribute('aria-label', playLabel)
    undo.hidden = (!s.layers && !recording) || armed
    const undoLabel = recording ? 'Discard this take' : 'Undo last layer'
    undo.title = undoLabel + ' (Z)'
    undo.setAttribute('aria-label', undoLabel)
    const text = get('take')
    text.hidden = s.mode === 'idle'
    label(
      text,
      armed
        ? timing.settings.sync
          ? 'Count in'
          : 'Play to start'
        : recording
          ? ((s.length - s.written) / context!.sampleRate).toFixed(1) + ' s'
          : paused
            ? 'Paused'
            : s.layers + (s.layers === 1 ? ' layer' : ' layers'),
    )
    if (!meter.hidden) paint(s)
  }
  function send(action: Action) {
    node?.port.postMessage(action)
  }
  function control(command: Command) {
    if (!node || !state) return
    audio.unlock()
    if (command === 'undo' && !sending && (state.mode === 'playing' || state.mode === 'paused'))
      return remove(layers.length - 1)
    if (command === 'record' && (state.mode === 'idle' || state.mode === 'playing')) {
      if (state.layers >= maxLayers) return
      // A fresh bus excludes the tails of notes already ringing when armed.
      timing.close()
      audio.capture(node, timing.settings.sync)
      sending = true
    }
    send({ command, seconds: Number(duration.value) })
  }
  function fail() {
    timing.reset()
    desk.close()
    wav.close()
    node?.port.close()
    node?.disconnect()
    context = undefined
    node = undefined
    audio.capture()
    sending = false
    state = undefined
    panel.hidden = true
    get('loop-error').hidden = !document.body.classList.contains('live')
  }
  async function connect(ctx: AudioContext, output: GainNode) {
    if (ctx === context) return
    context = ctx
    try {
      // The dev server serves ES modules directly. Production uses the
      // bundled worklet with all dependencies local to the lab.
      const url = import.meta.env.DEV
        ? new URL('/src/vision/lab/strings/loop.worklet.ts', document.baseURI).href
        : workletUrl
      await ctx.audioWorklet.addModule(url)
      if (ctx !== context || ctx.state === 'closed') return
      node = new AudioWorkletNode(ctx, 'airchestra-strings', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
      })
      node.connect(output)
      node.onprocessorerror = fail
      node.port.onmessage = ({ data }: MessageEvent<Message>) => {
        if (data.session !== session) return
        if ('take' in data) {
          layers.push(pack(data.take))
          desk.sync(layers, layers.length - 1)
          edited()
        } else if ('request' in data) wav.receive(data.request, data.mix)
        else if ('echo' in data) {
          if (!panel.hidden) echo(data.echo)
        } else {
          if (data.captureAt !== undefined && sending) audio.captureAt(data.captureAt)
          update(data)
          if (panel.hidden && document.body.classList.contains('live')) panel.hidden = false
        }
      }
      install()
    } catch {
      if (ctx === context) fail()
    }
  }
  wav.button.onclick = () => {
    if (!node || !state) return
    if (!levels(layers).some((g) => g > 0)) {
      notify('All layers are silent. Open Mixer to bring one up before saving.')
      return
    }
    audio.unlock()
    wav.start(node, state)
  }
  record.onclick = () => control('record')
  pause.onclick = () => control('pause')
  undo.onclick = () => control('undo')
  return {
    get rhythm() {
      return timing.settings
    },
    panelKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement && e.target.type === 'text') return true
      return timing.key(e) || desk.key(e)
    },
    get busy() {
      return sending || state?.mode === 'armed' || state?.mode === 'recording'
    },
    layers() {
      return [...layers]
    },
    load(doc?: Loaded) {
      session++
      wav.close()
      sending = false
      audio.capture()
      state = undefined
      panel.hidden = true
      layers = doc ? [...doc.data.layers] : []
      desk.close()
      desk.sync(layers)
      timing.reset(
        doc?.data.v === 3
          ? doc.data.rhythm
          : {
              ...defaults,
              bars: doc ? barOptions[lengths.indexOf(doc.data.duration)] : defaults.bars,
            },
      )
      queued = doc
      install()
    },
    open() {
      const ctx = audio.unlock()
      if (state && ctx === context) panel.hidden = false
      else void connect(ctx, audio.output())
    },
    close() {
      label(get('time'), '00:00.0')
      get('timeline').style.setProperty('--pos', '0%')
      panel.dataset.mode = 'idle'
      meter.hidden = pause.hidden = undo.hidden = true
      session++
      layers = []
      timing.reset()
      desk.sync(layers)
      queued = undefined
      state = undefined
      wav.close()
      panel.hidden = true
      get('loop-error').hidden = true
      audio.capture()
      sending = false
      send({ command: 'clear' })
    },
    suspend() {
      send({ command: 'hide' })
    },
    mark(hit: Marker, when: number | undefined) {
      if (sending && when !== undefined && context)
        send({ hit, frame: Math.round(when * context.sampleRate) })
    },
    key(e: KeyboardEvent) {
      if (panel.hidden || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.target instanceof HTMLSelectElement && e.key === ' ') return
      if (e.key.toLowerCase() === 's') {
        if (e.target instanceof HTMLSelectElement && e.target.id === 'sound') return
        e.preventDefault()
        if (!e.repeat) wav.button.click()
        return
      }
      const key = e.key.toLowerCase()
      const action = key === 'l' ? record : key === 'z' ? undo : key === ' ' ? pause : undefined
      if (action && !action.hidden) {
        e.preventDefault()
        if (!e.repeat) action.click()
      }
    },
  }
}
