// Loads one instrument's sample set onto a rack's context (TASKS L2.6).
import { INSTRUMENTS } from '../contracts/instruments'
import type { InstrumentId } from '../contracts/types'
import { loadBuffer, sampleUrl } from './buffers'

/** File name -> decoded buffer, for every file in INSTRUMENTS[id].samples. */
export type SampleSet = ReadonlyMap<string, AudioBuffer>

/** Every file of the set, fetched and decoded through the shared cache. Rejects when any file fails; the files
 *  that loaded stay cached, so a retry only fetches the failed ones. An instrument without samples (theremin,
 *  vocal) resolves to an empty set. */
export async function loadInstrumentSet(
  instrument: InstrumentId,
  ctx: BaseAudioContext,
): Promise<SampleSet> {
  const files = instrument === 'vocal' ? [] : INSTRUMENTS[instrument].samples
  const results = await Promise.allSettled(
    files.map((f) => loadBuffer(sampleUrl(instrument, f), ctx)),
  )
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
  if (failed) throw failed.reason
  return new Map(
    files.map((f, i) => [f, (results[i] as PromiseFulfilledResult<AudioBuffer>).value]),
  )
}
