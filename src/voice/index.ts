// L0 stub, replaced by L4
import type { Voice } from '../contracts/api'

const loadBasicPitch = () => import('@spotify/basic-pitch')

export function createVoice(ctx: AudioContext, mic: MediaStream): Voice {
  void ctx
  void mic

  return {
    level: () => 0,
    hum: async () => {
      void loadBasicPitch
      return []
    },
    beatbox: async () => [],
    recordTake: async () => ({
      audio: new Blob([], { type: 'audio/wav' }),
      offset: 0,
      duration: 0,
    }),
    cancel() {},
    pitchCorrect: async (clip) => clip,
    lyricsAvailable: async () => true,
    suggestLyrics: async () => ({ transcript: '', suggestions: [], demo: true }),
  }
}
