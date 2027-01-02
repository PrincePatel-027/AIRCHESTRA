// Picks the Tone context a rack builds its Tone nodes on (TASKS L2.1, TECH_SPEC 9.2 and 7.1-7.2).
import * as Tone from 'tone'

export type ToneContext = ReturnType<typeof Tone.getContext>

/** Called once per rack, inside createInstruments, never at module top level. */
export function toneContextFor(ctx: BaseAudioContext): ToneContext {
  // Live context after main.ts's Tone.setContext(ctx), or the offline context inside Tone.Offline.
  const global = Tone.getContext()
  if (global.rawContext === ctx) return global
  // A plain OfflineAudioContext (L3's export fallback): wrap it for this rack only.
  if (typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext) {
    return new Tone.OfflineContext(ctx)
  }
  // Never new Tone.Context() for the live path: the wiring order was broken.
  throw new Error('sound: Tone.setContext(ctx) must run before the rack is built on a live context')
}
