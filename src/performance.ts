// Composition root shared by the packaged studio and the original Air Stage URL.
// Mount the controls before binding the stage. One user gesture unlocks one clock.
import { monitor, timeline } from './ui/workspace'
import { connect } from './vision/lab/strings/main'
import { snap, period } from './vision/lab/strings/rhythm'
import { SAMPLE_RATE } from './contracts/constants'
import type { InstrumentId } from './contracts/types'

let refresh: ReturnType<typeof timeline> | undefined
connect(
  async (ctx, output) => {
    const [{ setContext }, { createInstruments, startSound }, { createStudio }] = await Promise.all(
      [import('tone'), import('./sound'), import('./studio')],
    )
    setContext(ctx)
    monitor(ctx, output)
    const rack = await startSound(ctx)
    refresh = timeline(createStudio(ctx, { rack, createInstruments }))
    return rack
  },
  (layers, tempo) => {
    refresh?.(
      layers.map((layer) => {
        const first = layer.markers.values().next().value?.[0]
        const instrument: InstrumentId =
          first && 'instrument' in first
            ? first.instrument
            : first && 'pad' in first
              ? first.pad.sound === 'tabla'
                ? 'tabla'
                : 'drumkit'
              : 'guitar'
        const frames = layer.audio.size / Float32Array.BYTES_PER_ELEMENT
        const length = tempo.sync ? period(SAMPLE_RATE, tempo) : frames
        const positions = [...layer.markers.entries()].flatMap(([frame, notes]) => {
          const dest = tempo.sync ? snap(frame, frames, length, tempo.bars, tempo.strength) : frame
          return notes.map(() => dest / length)
        })
        return { ...layer, instrument, positions }
      }),
      tempo,
    )
  },
)
