export const XCORR_MIN = 0.5
export const PAIR_MAX_MS = 400
export const TAP_MIN_IOI_MS = 150
export const TAP_HP_HZ = 2_000
export const TAP_THRESHOLD_MULTIPLIER = 8

export interface SpikeCsvRow {
  tap: number
  timeSource?: 'captureTime' | 'presentationTime'
  captureTime?: number
  presentationTime: number
  confirmedTime: number
  clickStart: number
  frameWaitMs?: number
  detectMs?: number
  confirmToClickMs?: number
  delegate?: 'GPU' | 'CPU'
  outputLatency: number
  baseLatency: number
}

export interface DetectedOnset {
  time: number
  score: number
}

export interface PairedOnset {
  referenceIndex: number
  soundIndex: number
  referenceTime: number
  soundTime: number
  errorMs: number
  absErrorMs: number
}

export interface PairingResult {
  matches: PairedOnset[]
  unmatchedReferenceIndices: number[]
  unmatchedSoundIndices: number[]
  ambiguousReferenceIndices: number[]
  ambiguousSoundIndices: number[]
}

export interface SpikeAnalysis {
  clickOnsets: DetectedOnset[]
  tapOnsets: DetectedOnset[]
  pairing: PairingResult
  attempted: number
  matched: number
  unmatchedReferences: number
  unmatchedSounds: number
  ambiguousReferences: number
  ambiguousSounds: number
  signedMeanMs: number | null
  signedP50Ms: number | null
  signedP95Ms: number | null
  signedMaxMs: number | null
  predictHorizonMs: number | null
  frameLagMs: { captureTime: number | null; presentationTime: number | null }
}

export interface AnalyseSpikeInput {
  samples: Float32Array
  sampleRate: number
  clickTemplate: Float32Array
  csvRows?: readonly SpikeCsvRow[]
  correlationMinimum?: number
  pairMaximumMs?: number
  minimumIoiMs?: number
  tapHighPassHz?: number
  tapThresholdMultiplier?: number
}

const mean = (values: readonly number[]) =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length

function nearestRank(values: readonly number[], percentile: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil(percentile * sorted.length) - 1)]
}

export function createSpikeClick(sampleRate: number): Float32Array {
  const duration = 0.01
  const edgeDuration = 0.0005
  const startFrequency = 1_000
  const endFrequency = 6_000
  const length = Math.round(duration * sampleRate)
  const output = new Float32Array(length)
  const sweep = (endFrequency - startFrequency) / duration

  for (let index = 0; index < length; index += 1) {
    const time = index / sampleRate
    const remaining = duration - time
    const attack = time < edgeDuration ? 0.5 * (1 - Math.cos((Math.PI * time) / edgeDuration)) : 1
    const release =
      remaining < edgeDuration ? 0.5 * (1 - Math.cos((Math.PI * remaining) / edgeDuration)) : 1
    const phase = 2 * Math.PI * (startFrequency * time + 0.5 * sweep * time * time)
    output[index] = 0.8 * attack * release * Math.sin(phase)
  }

  return output
}

function correlationAt(signal: Float32Array, template: Float32Array, start: number): number {
  if (start < 0 || start + template.length > signal.length) return 0
  let dot = 0
  let signalEnergy = 0
  let templateEnergy = 0
  for (let index = 0; index < template.length; index += 1) {
    const signalValue = signal[start + index]
    const templateValue = template[index]
    dot += signalValue * templateValue
    signalEnergy += signalValue * signalValue
    templateEnergy += templateValue * templateValue
  }
  const denominator = Math.sqrt(signalEnergy * templateEnergy)
  return denominator === 0 ? 0 : dot / denominator
}

export function detectClickOnsets(
  signal: Float32Array,
  template: Float32Array,
  sampleRate: number,
  minimumCorrelation = XCORR_MIN,
  minimumIoiMs = TAP_MIN_IOI_MS,
): DetectedOnset[] {
  if (template.length === 0 || signal.length < template.length) return []
  const hop = Math.max(1, Math.floor(sampleRate * 0.0005))
  const coarse: { index: number; score: number }[] = []
  for (let index = 0; index <= signal.length - template.length; index += hop) {
    coarse.push({ index, score: correlationAt(signal, template, index) })
  }

  const candidates: { index: number; score: number }[] = []
  for (let index = 0; index < coarse.length; index += 1) {
    const current = coarse[index]
    const previous = coarse[index - 1]?.score ?? Number.NEGATIVE_INFINITY
    const next = coarse[index + 1]?.score ?? Number.NEGATIVE_INFINITY
    if (current.score < minimumCorrelation || current.score < previous || current.score < next)
      continue

    let bestIndex = current.index
    let bestScore = current.score
    const from = Math.max(0, current.index - hop)
    const to = Math.min(signal.length - template.length, current.index + hop)
    for (let sample = from; sample <= to; sample += 1) {
      const score = correlationAt(signal, template, sample)
      if (score > bestScore) {
        bestIndex = sample
        bestScore = score
      }
    }
    candidates.push({ index: bestIndex, score: bestScore })
  }

  const minimumDistance = Math.round((minimumIoiMs / 1_000) * sampleRate)
  const accepted: { index: number; score: number }[] = []
  for (const candidate of [...candidates].sort((a, b) => b.score - a.score)) {
    if (accepted.some((onset) => Math.abs(onset.index - candidate.index) < minimumDistance))
      continue
    accepted.push(candidate)
  }

  return accepted
    .sort((a, b) => a.index - b.index)
    .map((candidate) => {
      const left = correlationAt(signal, template, candidate.index - 1)
      const center = candidate.score
      const right = correlationAt(signal, template, candidate.index + 1)
      const denominator = left - 2 * center + right
      const offset =
        denominator === 0 ? 0 : Math.max(-1, Math.min(1, (0.5 * (left - right)) / denominator))
      return { time: (candidate.index + offset) / sampleRate, score: candidate.score }
    })
}

function subtractClickTemplates(
  signal: Float32Array,
  template: Float32Array,
  clickOnsets: readonly DetectedOnset[],
  sampleRate: number,
): Float32Array {
  const residual = new Float32Array(signal)
  const templateEnergy = template.reduce((sum, value) => sum + value * value, 0)
  if (templateEnergy === 0) return residual

  for (const onset of clickOnsets) {
    const start = Math.round(onset.time * sampleRate)
    if (start < 0 || start + template.length > residual.length) continue
    let dot = 0
    for (let index = 0; index < template.length; index += 1) {
      dot += residual[start + index] * template[index]
    }
    const amplitude = dot / templateEnergy
    for (let index = 0; index < template.length; index += 1) {
      residual[start + index] -= amplitude * template[index]
    }
  }
  return residual
}

export function detectTapOnsets(
  signal: Float32Array,
  sampleRate: number,
  highPassHz = TAP_HP_HZ,
  thresholdMultiplier = TAP_THRESHOLD_MULTIPLIER,
  minimumIoiMs = TAP_MIN_IOI_MS,
): DetectedOnset[] {
  if (signal.length === 0) return []
  const filtered = new Float32Array(signal.length)
  const sampleInterval = 1 / sampleRate
  const timeConstant = 1 / (2 * Math.PI * highPassHz)
  const alpha = timeConstant / (timeConstant + sampleInterval)
  let previousInput = signal[0]
  let previousOutput = 0
  for (let index = 1; index < signal.length; index += 1) {
    const output = alpha * (previousOutput + signal[index] - previousInput)
    filtered[index] = output
    previousInput = signal[index]
    previousOutput = output
  }

  const noiseLength = Math.max(1, Math.min(Math.floor(sampleRate * 0.25), signal.length))
  const noise = Array.from(filtered.slice(0, noiseLength), (value) => Math.abs(value)).sort(
    (a, b) => a - b,
  )
  const noiseFloor = noise[Math.floor(noise.length / 2)]
  const threshold = Math.max(Number.EPSILON, noiseFloor * thresholdMultiplier)
  const minimumDistance = Math.round((minimumIoiMs / 1_000) * sampleRate)
  const onsets: DetectedOnset[] = []
  let lastIndex = -minimumDistance

  for (let index = 1; index < filtered.length; index += 1) {
    const level = Math.abs(filtered[index])
    if (level < threshold || index - lastIndex < minimumDistance) continue
    onsets.push({ time: index / sampleRate, score: level / threshold })
    lastIndex = index
  }
  return onsets
}

export function pairOnsets(
  referenceTimes: readonly number[],
  soundTimes: readonly number[],
  pairMaximumMs = PAIR_MAX_MS,
): PairingResult {
  const maximumSeconds = pairMaximumMs / 1_000
  const soundCandidates = referenceTimes.map((reference) =>
    soundTimes.flatMap((sound, index) =>
      Math.abs(sound - reference) <= maximumSeconds ? [index] : [],
    ),
  )
  const referenceCandidates = soundTimes.map((sound) =>
    referenceTimes.flatMap((reference, index) =>
      Math.abs(sound - reference) <= maximumSeconds ? [index] : [],
    ),
  )
  const matches: PairedOnset[] = []
  const matchedReferences = new Set<number>()
  const matchedSounds = new Set<number>()

  for (let referenceIndex = 0; referenceIndex < referenceTimes.length; referenceIndex += 1) {
    const candidates = soundCandidates[referenceIndex]
    if (candidates.length !== 1) continue
    const soundIndex = candidates[0]
    if (referenceCandidates[soundIndex].length !== 1) continue
    const errorMs = 1_000 * (soundTimes[soundIndex] - referenceTimes[referenceIndex])
    matches.push({
      referenceIndex,
      soundIndex,
      referenceTime: referenceTimes[referenceIndex],
      soundTime: soundTimes[soundIndex],
      errorMs,
      absErrorMs: Math.abs(errorMs),
    })
    matchedReferences.add(referenceIndex)
    matchedSounds.add(soundIndex)
  }

  const unmatchedReferenceIndices = referenceTimes.flatMap((_, index) =>
    soundCandidates[index].length === 0 ? [index] : [],
  )
  const unmatchedSoundIndices = soundTimes.flatMap((_, index) =>
    referenceCandidates[index].length === 0 ? [index] : [],
  )
  const ambiguousReferenceIndices = referenceTimes.flatMap((_, index) =>
    !matchedReferences.has(index) && soundCandidates[index].length > 0 ? [index] : [],
  )
  const ambiguousSoundIndices = soundTimes.flatMap((_, index) =>
    !matchedSounds.has(index) && referenceCandidates[index].length > 0 ? [index] : [],
  )

  return {
    matches,
    unmatchedReferenceIndices,
    unmatchedSoundIndices,
    ambiguousReferenceIndices,
    ambiguousSoundIndices,
  }
}

export function analyseSpike(input: AnalyseSpikeInput): SpikeAnalysis {
  const clickOnsets = detectClickOnsets(
    input.samples,
    input.clickTemplate,
    input.sampleRate,
    input.correlationMinimum,
    input.minimumIoiMs,
  )
  const residual = subtractClickTemplates(
    input.samples,
    input.clickTemplate,
    clickOnsets,
    input.sampleRate,
  )
  const tapOnsets = detectTapOnsets(
    residual,
    input.sampleRate,
    input.tapHighPassHz,
    input.tapThresholdMultiplier,
    input.minimumIoiMs,
  )
  const pairing = pairOnsets(
    tapOnsets.map((onset) => onset.time),
    clickOnsets.map((onset) => onset.time),
    input.pairMaximumMs,
  )
  const errors = pairing.matches.map((match) => match.errorMs)
  const p95 = nearestRank(errors, 0.95)
  const stableP95 = p95 === null ? null : Math.round(p95 * 1_000) / 1_000
  const predictHorizonMs = stableP95 === null ? null : Math.max(0, Math.ceil(stableP95 / 5) * 5)
  const captureLags: number[] = []
  const presentationLags: number[] = []

  if (input.csvRows && input.csvRows.length === clickOnsets.length) {
    for (const match of pairing.matches) {
      const row = input.csvRows[match.soundIndex]
      const lagMs = match.errorMs - 1_000 * (row.clickStart - row.confirmedTime)
      if (row.captureTime === undefined) presentationLags.push(lagMs)
      else {
        const delta = row.presentationTime - row.captureTime
        const captured = row.timeSource === 'presentationTime' ? lagMs - delta : lagMs
        captureLags.push(captured)
        presentationLags.push(captured + delta)
      }
    }
  }

  return {
    clickOnsets,
    tapOnsets,
    pairing,
    attempted: tapOnsets.length,
    matched: pairing.matches.length,
    unmatchedReferences: pairing.unmatchedReferenceIndices.length,
    unmatchedSounds: pairing.unmatchedSoundIndices.length,
    ambiguousReferences: pairing.ambiguousReferenceIndices.length,
    ambiguousSounds: pairing.ambiguousSoundIndices.length,
    signedMeanMs: mean(errors),
    signedP50Ms: nearestRank(errors, 0.5),
    signedP95Ms: p95,
    signedMaxMs: errors.length === 0 ? null : Math.max(...errors),
    predictHorizonMs,
    frameLagMs: {
      captureTime: mean(captureLags),
      presentationTime: mean(presentationLags),
    },
  }
}

export function parseSpikeCsv(csv: string): SpikeCsvRow[] {
  const [headerLine, ...lines] = csv.trim().split(/\r?\n/)
  if (!headerLine) return []
  const headers = headerLine.split(',')
  return lines.filter(Boolean).map((line) => {
    const values = line.split(',')
    const value = (name: string) => values[headers.indexOf(name)] ?? ''
    return {
      tap: Number(value('tap')),
      ...(value('timeSource') === 'presentationTime'
        ? { timeSource: 'presentationTime' as const }
        : value('timeSource') === 'captureTime'
          ? { timeSource: 'captureTime' as const }
          : {}),
      ...(value('captureTime') === '' ? {} : { captureTime: Number(value('captureTime')) }),
      presentationTime: Number(value('presentationTime')),
      confirmedTime: Number(value('confirmedTime')),
      clickStart: Number(value('clickStart')),
      ...(value('frameWaitMs') === '' ? {} : { frameWaitMs: Number(value('frameWaitMs')) }),
      ...(value('detectMs') === '' ? {} : { detectMs: Number(value('detectMs')) }),
      ...(value('confirmToClickMs') === ''
        ? {}
        : { confirmToClickMs: Number(value('confirmToClickMs')) }),
      ...(value('delegate') === '' ? {} : { delegate: value('delegate') as 'GPU' | 'CPU' }),
      outputLatency: Number(value('outputLatency')),
      baseLatency: Number(value('baseLatency')),
    }
  })
}

export function decodePcm16MonoWav(buffer: ArrayBuffer): {
  sampleRate: number
  samples: Float32Array
} {
  const view = new DataView(buffer)
  const text = (offset: number, length: number) =>
    String.fromCharCode(...new Uint8Array(buffer, offset, length))
  if (text(0, 4) !== 'RIFF' || text(8, 4) !== 'WAVE') throw new Error('Expected RIFF/WAVE')

  let offset = 12
  let sampleRate = 0
  let channels = 0
  let bitsPerSample = 0
  let format = 0
  let dataOffset = 0
  let dataLength = 0
  while (offset + 8 <= view.byteLength) {
    const chunk = text(offset, 4)
    const length = view.getUint32(offset + 4, true)
    if (chunk === 'fmt ') {
      format = view.getUint16(offset + 8, true)
      channels = view.getUint16(offset + 10, true)
      sampleRate = view.getUint32(offset + 12, true)
      bitsPerSample = view.getUint16(offset + 22, true)
    } else if (chunk === 'data') {
      dataOffset = offset + 8
      dataLength = length
    }
    offset += 8 + length + (length % 2)
  }

  if (format !== 1 || channels !== 1 || bitsPerSample !== 16 || dataLength === 0) {
    throw new Error('Expected mono 16-bit PCM WAV')
  }
  const samples = new Float32Array(dataLength / 2)
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = view.getInt16(dataOffset + index * 2, true) / 32_768
  }
  return { sampleRate, samples }
}
