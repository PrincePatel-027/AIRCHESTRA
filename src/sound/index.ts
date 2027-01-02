// L2 sound: the rack factory and the live rack wired to the bus (TASKS L2.1-L2.2, CONTRACTS main.ts wiring).
import type { CreateInstruments, InstrumentRack } from '../contracts/api'
import { bus } from '../contracts/bus'
import { setDecodeContext } from './buffers'
import { buildRack } from './rack'

/** Any context, live or offline. Builds every node on `ctx` and emits no sound:status. */
export const createInstruments: CreateInstruments = (ctx) => buildRack(ctx)

/** The live rack: emits sound:status and follows the note, bend, control and instrument:select events. */
export async function startSound(ctx: AudioContext): Promise<InstrumentRack> {
  // Buffers are decoded on the live context and shared with every offline rack (TECH_SPEC 9.2 buffers.ts).
  setDecodeContext(ctx)
  const rack = await buildRack(ctx, { onStatus: (status) => bus.emit('sound:status', status) })

  const offs = [
    bus.on('note:on', (e) => rack.noteOn(e)),
    bus.on('note:off', (e) => rack.noteOff(e)),
    bus.on('note:cancel', (e) => rack.cancel(e)),
    bus.on('note:bend', (e) => rack.bend(e)),
    bus.on('control', (e) => rack.control(e)),
    bus.on('instrument:select', ({ instrument }) => {
      // The error is already on sound:status; a later select of the same instrument retries.
      rack.load([instrument]).catch((error: unknown) => {
        console.warn(`sound: ${instrument} failed to load`, error)
      })
    }),
  ]

  return {
    ...rack,
    dispose() {
      for (const off of offs) off()
      rack.dispose()
      setDecodeContext(null)
    },
  }
}
