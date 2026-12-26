// Loads one instrument's sample set onto a rack's context.
import type { InstrumentId } from '../contracts/types'

// shortcut: no sample files exist yet, so every set resolves at once; TASKS L2.6 replaces this with
// fetch + decode into a shared buffer cache that evicts rejected URL promises.
export async function loadInstrumentSet(
  instrument: InstrumentId,
  ctx: BaseAudioContext,
): Promise<void> {
  void instrument
  void ctx
}
