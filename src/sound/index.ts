// L0 stub, replaced by L2
import type { CreateInstruments, InstrumentRack } from '../contracts/api'

const noop = () => undefined

export const createInstruments: CreateInstruments = async (ctx) => ({
  context: ctx,
  output: ctx.destination,
  load: async () => undefined,
  noteOn: noop,
  noteOff: noop,
  cancel: noop,
  bend: noop,
  control: noop,
  playAudio: noop,
  dispose: noop,
})

export async function startSound(ctx: AudioContext): Promise<InstrumentRack> {
  return createInstruments(ctx)
}
