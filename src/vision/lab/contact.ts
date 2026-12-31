import type { VisionEngineOptions } from '../engine'
import type { TrackedHand } from '../hands'
import type { ResolvedInstrument } from '../layouts'
import { TIPS, inFrame, type FingerView } from '../gestures/keys'

type Pose = { x: number; y: number; base: number; visible: boolean }
type Lift = { index: number; note: number; time: number; confirmed: boolean }
type HandState = { rest: Pose[]; last: number; stable: number; lift?: Lift }
const median = (a: number[]) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)]

// Contact mode starts with fingers resting on the surface. A hand gets one
// pending target, locked before lifting. Reacquisition only establishes rest.
export function contactKeys(events: Pick<VisionEngineOptions, 'emitNote' | 'emitOff' | 'id'>) {
  const hands = new Map<number, HandState>()
  const voices = new Map<number, { id: string; until: number }>()
  function reset(time: number) {
    hands.clear()
    for (const { id } of voices.values()) events.emitOff({ id, time })
    voices.clear()
  }
  function push(
    time: number,
    tracks: TrackedHand[],
    layout: ResolvedInstrument,
    center: number,
    halfHeight: number,
    travel: number,
  ) {
    const view: FingerView[] = []
    const raised = new Set<number>()
    for (const [note, voice] of voices)
      if (time >= voice.until) {
        events.emitOff({ time, id: voice.id })
        voices.delete(note)
      }
    for (const id of hands.keys()) if (!tracks.some((t) => t.id === id)) hands.delete(id)
    const pitch = layout.lines[0].x1 - layout.lines[0].x0
    const target = (p: Pose) =>
      Math.abs(p.y - center) <= halfHeight
        ? layout.lines.find((l) => p.x >= l.x0 && p.x < l.x1)?.resolvedNote
        : undefined
    const threshold = Math.max(0.024, travel * 1.35)
    for (const { id, hand } of tracks) {
      const p = hand.landmarks
      const pose = TIPS.map((t) => ({
        x: p[t].x,
        y: p[t].y,
        base: p[t - 3].y,
        visible: inFrame(p[t]) && inFrame(p[t - 3]),
      }))
      const visible = pose.map((v) => v.visible)
      const prior = hands.get(id)
      const restart = () => hands.set(id, { rest: pose, last: time, stable: 1 })
      if (!prior || time - prior.last > 0.25 || visible.filter(Boolean).length < 3) {
        if (visible.filter(Boolean).length >= 3) restart()
        else hands.delete(id)
        continue
      }
      prior.last = time
      const rest = prior.rest
      const dy = pose.map((v, i) => rest[i].y - v.y)
      const drift = median(dy.filter((_, i) => visible[i]))
      const dx = pose.map((v, i) => Math.abs(rest[i].x - v.x))
      if (Math.abs(drift) > threshold || median(dx.filter((_, i) => visible[i])) > pitch * 0.4) {
        restart()
        continue
      }
      const lift = pose.map((v, i) =>
        visible[i] && rest[i].visible
          ? Math.min(dy[i], dy[i] - drift, dy[i] + v.base - rest[i].base)
          : 0,
      )
      const peak = Math.max(...lift)
      const i = lift.indexOf(peak)
      const pending = prior.lift
      if (pending) {
        const k = pending.index
        const offset = dy[k] - drift
        if (
          !visible[k] ||
          lift.some((v, j) => j !== k && v > threshold && v > lift[k] * 0.7) ||
          time - pending.time > 1.2 ||
          dx[k] > pitch * 0.8
        ) {
          restart()
          continue
        }
        if (lift[k] >= threshold * 0.7 && time - pending.time >= 0.045) pending.confirmed = true
        if (offset <= threshold * 0.4 && dy[k] <= threshold * 0.6) {
          const note = pending.note
          if (
            pending.confirmed &&
            Math.abs(offset) < threshold &&
            dx[k] < pitch * 0.45 &&
            !voices.has(note)
          ) {
            const voice = events.id()
            events.emitNote({
              id: voice,
              time,
              note,
              velocity: 0.72,
              instrument: 'keys',
              source: 'gesture',
            })
            voices.set(note, { id: voice, until: time + 0.28 })
          }
          restart()
        } else if (pending.confirmed) raised.add(pending.note)
      } else if (prior.stable >= 3 && peak >= threshold) {
        const note = target(rest[i])
        if (
          note !== undefined &&
          dx[i] < pitch * 0.7 &&
          lift.every((v, j) => j === i || v < peak * 0.7)
        ) {
          prior.lift = { index: i, note, time, confirmed: false }
        } else restart()
      } else {
        if (peak >= threshold || dy.some((v, j) => visible[j] && Math.abs(v) > threshold * 1.5)) {
          restart()
          continue
        }
        prior.stable++
        for (const [j, v] of pose.entries()) {
          if (!visible[j] || !rest[j].visible) {
            rest[j] = v
            continue
          }
          if (Math.abs(dy[j]) > threshold * 0.55) continue
          rest[j].x += 0.35 * (v.x - rest[j].x)
          rest[j].y += 0.2 * (v.y - rest[j].y)
          rest[j].base += 0.2 * (v.base - rest[j].base)
        }
      }
      for (const [j, point] of TIPS.entries()) {
        const note = prior.lift?.index === j ? prior.lift.note : target(pose[j])
        view.push({
          handId: id,
          point,
          note,
          state:
            !visible[j] || note === undefined ? 'outside' : voices.has(note) ? 'down' : 'ready',
        })
      }
    }
    return { view, raised }
  }
  return { push, reset }
}
