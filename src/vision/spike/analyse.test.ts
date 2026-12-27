import { describe, expect, it } from 'vitest'

import {
  analyseSpike,
  createSpikeClick,
  pairOnsets,
  parseSpikeCsv,
  type SpikeCsvRow,
} from './analyse'

const mulberry32 = (seed: number) => () => {
  let value = (seed += 0x6d2b79f5)
  value = Math.imul(value ^ (value >>> 15), value | 1)
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
  return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
}

function add(
  signal: Float32Array,
  sampleRate: number,
  time: number,
  values: Float32Array,
  gain = 1,
) {
  const start = Math.round(time * sampleRate)
  for (let index = 0; index < values.length && start + index < signal.length; index += 1) {
    signal[start + index] += values[index] * gain
  }
}

function csvRow(tap: number, interval: number, captureTime?: number): SpikeCsvRow {
  return {
    tap,
    ...(captureTime === undefined ? {} : { captureTime }),
    presentationTime: 1_000 + tap * 100,
    confirmedTime: 10,
    clickStart: 10 + interval,
    outputLatency: 0.02,
    baseLatency: 0.01,
  }
}

describe('parseSpikeCsv', () => {
  it('keeps the per-stage latency breakdown and delegate', () => {
    const rows = parseSpikeCsv(
      'tap,captureTime,presentationTime,confirmedTime,clickStart,frameWaitMs,detectMs,confirmToClickMs,delegate,outputLatency,baseLatency\n0,100,103,1.25,1.3,5,7,50,GPU,0.048,0.01',
    )

    expect(rows).toEqual([
      {
        tap: 0,
        captureTime: 100,
        presentationTime: 103,
        confirmedTime: 1.25,
        clickStart: 1.3,
        frameWaitMs: 5,
        detectMs: 7,
        confirmToClickMs: 50,
        delegate: 'GPU',
        outputLatency: 0.048,
        baseLatency: 0.01,
      },
    ])
  })
})

describe('pairOnsets', () => {
  it('matches only mutually unique pairs and retains ambiguous and unmatched events', () => {
    const paired = pairOnsets([0.5, 1.5, 2.5, 3.5, 4.5], [0.53, 1.48, 2.5, 4.3, 4.7, 5.6])

    expect(paired.matches).toHaveLength(3)
    expect(paired.matches[0].errorMs).toBeCloseTo(30, 10)
    expect(paired.matches[1].errorMs).toBeCloseTo(-20, 10)
    expect(paired.matches[2].errorMs).toBeCloseTo(0, 10)
    expect(paired.unmatchedReferenceIndices).toEqual([3])
    expect(paired.unmatchedSoundIndices).toEqual([5])
    expect(paired.ambiguousReferenceIndices).toEqual([4])
    expect(paired.ambiguousSoundIndices).toEqual([3, 4])
  })
})

describe('analyseSpike', () => {
  it('recovers hand-computed signed delays and reports horizon, lag, unmatched and ambiguous data', () => {
    const sampleRate = 16_000
    const signal = new Float32Array(sampleRate * 7)
    const random = mulberry32(42)
    for (let index = 0; index < signal.length; index += 1) {
      signal[index] = (random() - 0.5) * 0.0001
    }

    const tapTimes = [0.5, 1.5, 2.5, 3.5, 4.5]
    const tap = new Float32Array([0.9, -0.45, 0.2])
    for (const time of tapTimes) add(signal, sampleRate, time, tap)

    const clickTimes = [0.528, 1.48, 2.5, 4.3, 4.7, 5.6]
    const click = createSpikeClick(sampleRate)
    for (const time of clickTimes) add(signal, sampleRate, time, click)

    const csvRows = [
      csvRow(0, 0.023, 1_000),
      csvRow(1, -0.025),
      csvRow(2, -0.005, 1_200),
      csvRow(3, 0, 1_300),
      csvRow(4, 0, 1_400),
      csvRow(5, 0, 1_500),
    ]
    const analysis = analyseSpike({ samples: signal, sampleRate, clickTemplate: click, csvRows })

    expect(analysis.clickOnsets).toHaveLength(6)
    expect(analysis.tapOnsets).toHaveLength(5)
    expect(analysis.pairing.matches).toHaveLength(3)
    const delays = analysis.pairing.matches.map((match) => match.errorMs)
    expect(delays[0]).toBeCloseTo(28, 0)
    expect(delays[1]).toBeCloseTo(-20, 0)
    expect(delays[2]).toBeCloseTo(0, 0)
    expect(analysis.unmatchedReferences).toBe(1)
    expect(analysis.unmatchedSounds).toBe(1)
    expect(analysis.ambiguousReferences).toBe(1)
    expect(analysis.ambiguousSounds).toBe(2)
    expect(analysis.predictHorizonMs).toBe(30)
    expect(analysis.frameLagMs.captureTime).toBeCloseTo(5, 0)
    expect(analysis.frameLagMs.presentationTime).toBeCloseTo(5, 0)
  })
})
it('rounds 30 ms stably and distinguishes the presentation timestamp from capture', () => {
  const sampleRate = 16000,
    samples = new Float32Array(sampleRate * 4)
  const clickTemplate = createSpikeClick(sampleRate)
  for (const t of [0.5, 1.5, 2.5]) {
    add(samples, sampleRate, t, new Float32Array([0.9, -0.45, 0.2]))
    add(samples, sampleRate, t + 0.03, clickTemplate)
  }
  const analysis = analyseSpike({
    samples,
    sampleRate,
    clickTemplate,
    csvRows: [0, 1, 2].map((i) => csvRow(i, 0.022, 990 + i * 100)),
  })
  expect(analysis.matched).toBe(3)
  expect(analysis.predictHorizonMs).toBe(30)
  expect(analysis.frameLagMs.captureTime).toBeCloseTo(8, 2)
  expect(analysis.frameLagMs.presentationTime).toBeCloseTo(18, 2)
})
