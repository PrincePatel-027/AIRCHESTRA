// Store linear gain. The monitor mute is downstream and never changes a take.
export type Channel = { name: string; volume: number; muted: boolean; solo: boolean }
export const nameLimit = 32
export function isChannel(value: unknown): value is Channel {
  if (!value || typeof value !== 'object') return false
  const c = value as Partial<Channel>
  return (
    typeof c.name === 'string' &&
    !!c.name.trim() &&
    c.name.length <= nameLimit &&
    typeof c.volume === 'number' &&
    c.volume >= 0 &&
    c.volume <= 1 &&
    typeof c.muted === 'boolean' &&
    typeof c.solo === 'boolean' &&
    !(c.muted && c.solo)
  )
}

// A fresh worklet take has unity gain until the first mixer edit.
export function levels(tracks: readonly { mix?: Channel }[]) {
  const soloing = tracks.some((t) => t.mix?.solo)
  return tracks.map(({ mix }) => (mix?.muted || (soloing && !mix?.solo) ? 0 : (mix?.volume ?? 1)))
}
