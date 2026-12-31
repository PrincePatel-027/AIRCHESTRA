import type { ResolvedInstrument } from '../layouts'
import type { TrackedHand } from '../hands'
import { BAND_HALF_HEIGHT, TIPS, croppedHand, inFrame, tipReference } from '../gestures/keys'

type Reading = {
  horizontal?: number
  extent?: number
  keyHeight?: number
  message: string
  done: boolean
  center?: number
  travel?: number
  width?: number
  span?: number
}
function percentile(values: number[], q: number) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor((values.length - 1) * q)]
}

// Use audio timestamps and stable IDs. No frames are saved to disk.
export function measureRest(tabletop = false, tipsOnly = false, flat = false) {
  let started: number | undefined,
    first: number | undefined,
    identity = ''
  const centers: number[] = [],
    extents: number[] = []
  const heights: number[] = []
  const handWidths: number[] = []
  const byHand = new Map<number, number[]>()
  const medians: number[] = []
  const movements = new Map<string, number[]>()
  return (time: number, tracks: TrackedHand[]): Reading => {
    if (flat) started ??= time
    if (flat && time - started! > 4)
      return {
        done: true,
        message:
          'Using the current keys. Lift and tap over a key, or adjust the keyboard in Advanced tools.',
      }
    if (tabletop && started === undefined && !tracks.length)
      return {
        done: false,
        message: 'No hand detected. Bring more of your hands into view until the markers appear.',
      }
    started ??= time
    if (time - started > 8)
      return {
        done: true,
        message: 'Could not get a steady reading. Keep your hands visible and try again.',
      }
    const current = tracks
      .map(
        (t) => t.id + (tabletop && (tipsOnly || croppedHand(t.hand.landmarks)) ? 'tips' : 'full'),
      )
      .sort()
      .join('/')
    if (!current || current !== identity) {
      centers.length = extents.length = 0
      heights.length = 0
      handWidths.length = 0
      medians.length = 0
      movements.clear()
      byHand.clear()
      first = time
      identity = current
    }
    if (!current) return { done: false, message: 'Show one or both hands in playing position.' }
    const xs = tracks.flatMap((t) => TIPS.map((i) => t.hand.landmarks[i].x))
    const left = Math.min(...xs),
      right = Math.max(...xs)
    centers.push((left + right) / 2)
    extents.push(right - left)
    for (const { id, hand } of tracks) {
      const p = hand.landmarks
      const partial = tabletop && (tipsOnly || croppedHand(p))
      if (tabletop && TIPS.some((i) => !inFrame(p[i]) || (!partial && !inFrame(p[i - 3])))) {
        identity = ''
        return { done: false, message: 'Show all five fingertips of each hand for the fit.' }
      }
      const tips = TIPS.map((t) => p[t].x)
      const width = Math.max(...tips) - Math.min(...tips)
      if (width > 0.06) handWidths.push(width)
      const values = byHand.get(id) ?? []
      values.push(...TIPS.map((t) => p[t].y))
      byHand.set(id, values)
      const palm = [0, 5, 9, 13, 17].reduce((v, i) => v + p[i].y, 0) / 5
      for (const tip of TIPS) {
        const key = id + '/' + tip
        const samples = movements.get(key) ?? []
        samples.push(p[tip].y - (partial ? tipReference(p, tip)! : tabletop ? p[tip - 3].y : palm))
        movements.set(key, samples)
        heights.push(p[tip].y)
      }
    }
    medians.push(percentile(heights.slice(-movements.size), 0.5))
    const elapsed = time - (first ?? time)
    if (elapsed < (flat ? 1 : 2) || heights.length < (flat ? 7 : 20) * movements.size)
      return {
        done: false,
        message: 'Hold still · ' + Math.min(99, Math.floor(elapsed * (flat ? 4 : 2)) * 25) + '%',
      }
    const spans = [...movements.values()].map((v) => percentile(v, 0.95) - percentile(v, 0.05))
    const noise = percentile(spans, 0.9)
    // Fit the extremes of each finger's resting position, not individual noisy samples.
    const restingHeight = percentile(heights, 0.5)
    const reach = Math.max(
      ...[...movements.values()].map((samples) => Math.abs(percentile(samples, 0.5))),
    )
    const low = percentile(heights, 0.04),
      high = percentile(heights, 0.96)
    const padding = Math.max(0.14, Math.min(0.26, reach * 0.75))
    const span = handWidths.length ? percentile(handWidths, 0.35) : undefined
    const floor =
      tabletop && span ? Math.max(12, Math.min(18, Math.round(span * 115))) : tabletop ? 18 : 25
    const travel = Math.max(floor, Math.ceil(noise * 1500))
    // At a shallow camera angle most of the desk is near the bottom edge.
    // Keep space for the actual tap, trimming only surplus padding.
    const bottom = flat
      ? Math.min(1, high + 0.04)
      : tabletop
        ? Math.min(1, high + padding)
        : high + padding
    const keyHeight = Math.max(
      Math.round(200 * BAND_HALF_HEIGHT),
      Math.ceil((bottom - low + (flat ? 0.14 : 0.06)) * 100),
    )
    const center = flat
      ? Math.round((low + high - 0.1) * 50)
      : tabletop
        ? Math.round((low + high + travel / 1000) * 50)
        : Math.round((low + bottom - 0.06) * 50)
    if (
      byHand.size > 1 &&
      [...byHand.values()].some(
        (values) => Math.abs(percentile(values, 0.5) - restingHeight) > BAND_HALF_HEIGHT * 1.5,
      )
    )
      return { done: true, message: 'Bring both hands to the same height and retry.' }
    if (!flat && tabletop && high + travel / 1000 + 0.02 > 1)
      return {
        done: true,
        message:
          'Too close to the bottom edge. Move your hands slightly farther from the laptop and choose Fit to hands.',
      }
    if (
      restingHeight < 0.14 ||
      center < 18 ||
      (!tabletop && restingHeight > 0.79) ||
      keyHeight > 60 ||
      low < 0.025 ||
      (!tabletop && high > 0.88)
    )
      return {
        done: true,
        message: 'Move your fingertips closer to the middle of the screen and retry.',
      }
    if (
      (tabletop && percentile(centers, 0.95) - percentile(centers, 0.05) > 0.045) ||
      percentile(medians, 0.95) - percentile(medians, 0.05) > 0.045 ||
      noise > 0.035 ||
      Math.max(...spans) > 0.065
    )
      return { done: true, message: 'Too much finger movement. Hold still and retry.' }
    return {
      done: true,
      keyHeight: flat ? Math.ceil(keyHeight / 2) * 2 : keyHeight,
      center: clampCenter(center, keyHeight),
      travel,
      span,
      horizontal: tabletop ? Math.round(100 * percentile(centers, 0.5)) : 50,
      extent: tabletop ? percentile(extents, 0.5) : undefined,
      message: 'Fit applied. Adjust key height or width in Advanced tools if needed.',
    }
  }
}

// Aim for five fingers across five keys. Anchor the keyboard so it never moves mid-phrase.
export function fittedWidth(layout: ResolvedInstrument, span: number, extent = 0) {
  const pitch = layout.lines[0].x1 - layout.lines[0].x0
  return Math.max(
    40,
    Math.min(
      100,
      Math.max(
        Math.ceil((100 * extent) / ((layout.lines.length - 1) * pitch)),
        Math.round((100 * span) / (4 * pitch)),
      ),
    ),
  )
}
export function clampHorizontal(layout: ResolvedInstrument, width: number, horizontal: number) {
  const edge = (layout.lines.at(-1)!.x1 - 0.5) * width
  return Math.max(edge, Math.min(100 - edge, horizontal))
}
export function resizeKeys(
  layout: ResolvedInstrument,
  width: number,
  horizontal = 50,
): ResolvedInstrument {
  const scale = width / 100
  const anchor = clampHorizontal(layout, width, horizontal) / 100
  const at = (x: number) => anchor + (x - 0.5) * scale
  return { ...layout, lines: layout.lines.map((l) => ({ ...l, x0: at(l.x0), x1: at(l.x1) })) }
}

export function clampCenter(center: number, keyHeight: number) {
  const edge = Math.ceil(keyHeight / 2)
  return Math.max(edge, Math.min(100 - edge, center))
}

// With uneven finger spacing a span-only fit can put two fingertips on one
// key. Search the same width and offset that the manual controls can render.
// Prefer distinct keys, then the middle of each key. Run only at fit time.
function fitTargets(layout: ResolvedInstrument, xs: number[], preferred: number, center: number) {
  let best = { width: preferred, horizontal: center, cost: Infinity }
  const lines = layout.lines
  for (let width = 40; width <= 100; width++) {
    const step = ((lines[0].x1 - lines[0].x0) * width) / 100
    const anchor = clampHorizontal(layout, width, center)
    for (let shift = -10; shift <= 10; shift++) {
      const horizontal =
        Math.round(clampHorizontal(layout, width, anchor + shift * step * 5) * 10) / 10
      const left = horizontal / 100 + ((lines[0].x0 - 0.5) * width) / 100
      let cost = ((width - preferred) / 40) ** 2 + (shift / 30) ** 2
      let previous = -1
      for (const x of xs) {
        const position = (x - left) / step
        const key = Math.floor(position)
        if (key < 0 || key >= lines.length) cost += 10
        else if (key === previous) cost += 2
        cost += (position - key - 0.5) ** 2
        previous = key
      }
      if (cost < best.cost) best = { width, horizontal, cost }
    }
  }
  return best
}

// Curl detection learns each finger separately. A clipped thumb should not
// restart the keyboard fit for the other nine fingers.
export function measurePalm(layout: ResolvedInstrument) {
  const history: {
    xs: number[]
    left: number
    right: number
    top: number
    bottom: number
    span: number
    time: number
  }[] = []
  let start: number | undefined
  return (time: number, tracks: TrackedHand[]): Reading => {
    start ??= time
    if (time - start > 7)
      return {
        done: true,
        message: 'Fit incomplete. Use Fit to hands when the fingertips are in view.',
      }
    const groups = tracks
      .map(({ hand: h }) => TIPS.map((i) => h.landmarks[i]).filter(inFrame))
      .filter((a) => a.length >= 3)
    if (!groups.length)
      return { done: false, message: 'Show your open fingers and knuckles over the desk.' }
    const tips = groups.flat()
    const xs = tips.map((p) => p.x),
      ys = tips.map((p) => p.y)
    const widths = groups.map(
      (g) => Math.max(...g.map((p) => p.x)) - Math.min(...g.map((p) => p.x)),
    )
    history.push({
      xs: xs.sort((a, b) => a - b),
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
      span: Math.min(...widths),
      time,
    })
    while (history.length && time - history[0].time > 1.6) history.shift()
    if (history.length < 6 || time - history[0].time < 0.95)
      return { done: false, message: 'Rest your hands on the desk with fingers extended.' }
    const mid = (field: 'left' | 'right' | 'top' | 'bottom' | 'span') =>
      percentile(
        history.map((v) => v[field]),
        0.5,
      )
    const left = mid('left'),
      right = mid('right'),
      top = mid('top'),
      bottom = mid('bottom')
    if (
      history.filter(
        (v) =>
          Math.max(
            Math.abs(v.left - left),
            Math.abs(v.right - right),
            Math.abs(v.top - top),
            Math.abs(v.bottom - bottom),
          ) < 0.06,
      ).length <
      history.length * 0.65
    )
      return { done: false, message: 'Keep both hands still for a moment.' }
    const keyHeight = Math.min(60, Math.max(28, 2 * Math.ceil((bottom - top + 0.12) * 50)))
    const count = percentile(
      history.map((v) => v.xs.length),
      0.5,
    )
    const matching = history.filter((v) => v.xs.length === count)
    const positions = Array.from({ length: count }, (_, i) =>
      percentile(
        matching.map((v) => v.xs[i]),
        0.5,
      ),
    )
    const span = mid('span')
    const { width, horizontal } = fitTargets(
      layout,
      positions,
      fittedWidth(layout, span, right - left),
      (left + right) * 50,
    )
    return {
      done: true,
      span,
      extent: right - left,
      width,
      horizontal,
      keyHeight,
      center: clampCenter(Math.round((top + bottom) * 50), keyHeight),
      travel: 18,
      message: 'Fit applied. Keep your fingers extended until the mint rings appear.',
    }
  }
}
