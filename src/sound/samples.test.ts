/// <reference types="node" />
// Sample asset gate (TECH_SPEC 14.2, INSTRUMENTS 6, SAMPLES.md): every file INSTRUMENTS lists exists under
// public/samples/<id>/ as RIFF/WAVE PCM 16-bit mono at SAMPLE_RATE, the first sample at 10 % of the peak is
// within the first 1 ms, the length is within SAMPLE_MAX_S plus 1 ms, each folder is within SAMPLE_SET_MAX_MB,
// and LICENSES.md has a row per file. It fails for ENABLED_INSTRUMENTS and only reports for the rest.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ENABLED_INSTRUMENTS, SAMPLE_RATE } from '../contracts/constants'
import { INSTRUMENTS } from '../contracts/instruments'
import type { PlayableInstrumentId } from '../contracts/types'

const ROOT = fileURLToPath(new URL('../../public/samples/', import.meta.url))

// Lane budgets from TECH_SPEC 12.4 (not shared constants, so they are written here as documented).
const SAMPLE_MAX_S: Partial<Record<PlayableInstrumentId, number>> = {
  tabla: 1.5,
  drumkit: 1.5,
  keys: 2.4,
  guitar: 3.0,
  sitar: 4.0,
}
const SAMPLE_MAX_S_BY_PIECE: Record<string, number> = {
  'drumkit/crash': 3.0,
  'drumkit/hat_open': 3.0,
}
const SAMPLE_SET_MAX_BYTES = 8 * 10 ** 6 // SAMPLE_SET_MAX_MB = 8 MB (10^6 bytes) per folder
const LENGTH_SLACK_S = 0.001
const ATTACK_SAMPLES = SAMPLE_RATE / 1000 // INSTRUMENTS 6: attack within the first 1 ms (48 samples)
const ONSET_FRACTION = 0.1

/** File names (`<id>/<file>`) with a row in the LICENSES.md "Files" table. */
function licenceRows(): Set<string> {
  const text = readFileSync(`${ROOT}LICENSES.md`, 'utf8')
  const start = text.indexOf('\n## Files')
  if (start < 0) return new Set()
  const end = text.indexOf('\n## ', start + 1)
  const table = text.slice(start, end < 0 ? undefined : end)
  const rows = new Set<string>()
  for (const line of table.split(/\r?\n/)) {
    const match = /^\|\s*`([^`]+)`\s*\|/.exec(line)
    if (match) rows.add(match[1])
  }
  return rows
}

/** Format, onset and length problems of one WAV file; [] when it passes. */
function wavProblems(name: string, bytes: Uint8Array, maxSeconds: number): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (bytes.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return [`${name}: not RIFF/WAVE`]

  let fmt: DataView | undefined
  let data: DataView | undefined
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true)
    const body = new DataView(
      bytes.buffer,
      bytes.byteOffset + at + 8,
      Math.min(size, bytes.length - at - 8),
    )
    if (tag(at) === 'fmt ') fmt = body
    else if (tag(at) === 'data') data = body
    at += 8 + size + (size % 2)
  }
  if (!fmt || fmt.byteLength < 16 || !data) return [`${name}: missing fmt or data chunk`]

  const format = fmt.getUint16(0, true)
  const channels = fmt.getUint16(2, true)
  const rate = fmt.getUint32(4, true)
  const bits = fmt.getUint16(14, true)
  const problems: string[] = []
  if (format !== 1 || bits !== 16)
    problems.push(`${name}: not PCM 16-bit (format ${format}, ${bits} bits)`)
  if (channels !== 1) problems.push(`${name}: ${channels} channels, not mono`)
  if (rate !== SAMPLE_RATE) problems.push(`${name}: ${rate} Hz, not ${SAMPLE_RATE}`)
  if (problems.length > 0) return problems

  const frames = Math.floor(data.byteLength / 2)
  let peak = 0
  for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(data.getInt16(i * 2, true)))
  if (peak === 0) return [`${name}: silent`]
  let onset = 0
  while (Math.abs(data.getInt16(onset * 2, true)) < ONSET_FRACTION * peak) onset++
  if (onset >= ATTACK_SAMPLES)
    problems.push(`${name}: attack at sample ${onset}, not within ${ATTACK_SAMPLES}`)
  const seconds = frames / SAMPLE_RATE
  if (seconds > maxSeconds + LENGTH_SLACK_S)
    problems.push(`${name}: ${seconds.toFixed(3)} s over ${maxSeconds} s`)
  return problems
}

function instrumentProblems(id: PlayableInstrumentId, licensed: Set<string>): string[] {
  const problems: string[] = []
  const folder = `${ROOT}${id}/`
  const limit = SAMPLE_MAX_S[id]
  if (limit === undefined) return [`${id}: no SAMPLE_MAX_S budget`]
  if (!existsSync(folder)) return [`${id}: folder public/samples/${id}/ missing`]

  for (const file of INSTRUMENTS[id].samples) {
    const name = `${id}/${file}`
    if (!licensed.has(name)) problems.push(`${name}: no LICENSES.md row`)
    if (!existsSync(`${folder}${file}`)) {
      problems.push(`${name}: missing`)
      continue
    }
    const piece = file.replace(/_v\d+\.wav$/, '')
    problems.push(
      ...wavProblems(
        name,
        readFileSync(`${folder}${file}`),
        SAMPLE_MAX_S_BY_PIECE[`${id}/${piece}`] ?? limit,
      ),
    )
  }

  const bytes = readdirSync(folder).reduce(
    (sum, file) => sum + statSync(`${folder}${file}`).size,
    0,
  )
  if (bytes > SAMPLE_SET_MAX_BYTES)
    problems.push(`${id}: folder is ${bytes} bytes, over ${SAMPLE_SET_MAX_BYTES}`)
  return problems
}

const sampled = (Object.keys(INSTRUMENTS) as PlayableInstrumentId[]).filter(
  (id) => INSTRUMENTS[id].samples.length > 0,
)

describe('public/samples (TECH_SPEC 14.2)', () => {
  const licensed = licenceRows()

  it.each(sampled)(
    '%s: every listed file exists, has the right format, onset, length and a licence row',
    (id) => {
      const problems = instrumentProblems(id, licensed)
      if (ENABLED_INSTRUMENTS.includes(id)) expect(problems).toEqual([])
      else if (problems.length > 0)
        console.warn(`samples, report only (${id} not enabled):\n${problems.join('\n')}`)
    },
  )

  it('reads a well-formed file as passing and flags stereo, late attack and over-length files', () => {
    const wav = (channels: number, samples: number[]) => {
      const bytes = new Uint8Array(44 + samples.length * 2)
      const view = new DataView(bytes.buffer)
      bytes.set(
        [...'RIFF'].map((c) => c.charCodeAt(0)),
        0,
      )
      view.setUint32(4, 36 + samples.length * 2, true)
      bytes.set(
        [...'WAVEfmt '].map((c) => c.charCodeAt(0)),
        8,
      )
      view.setUint32(16, 16, true)
      view.setUint16(20, 1, true)
      view.setUint16(22, channels, true)
      view.setUint32(24, SAMPLE_RATE, true)
      view.setUint32(28, SAMPLE_RATE * channels * 2, true)
      view.setUint16(32, channels * 2, true)
      view.setUint16(34, 16, true)
      bytes.set(
        [...'data'].map((c) => c.charCodeAt(0)),
        36,
      )
      view.setUint32(40, samples.length * 2, true)
      samples.forEach((s, i) => view.setInt16(44 + i * 2, s, true))
      return bytes
    }
    const late = [...Array<number>(48).fill(0), 1000]
    expect(wavProblems('ok', wav(1, [0, 1000, 500]), 1)).toEqual([])
    expect(wavProblems('st', wav(2, [0, 1000]), 1)).toEqual(['st: 2 channels, not mono'])
    expect(wavProblems('late', wav(1, late), 1)).toEqual([
      'late: attack at sample 48, not within 48',
    ])
    expect(wavProblems('long', wav(1, [1000, ...Array<number>(97).fill(0)]), 0.001)).toEqual([
      'long: 0.002 s over 0.001 s',
    ])
  })
})
