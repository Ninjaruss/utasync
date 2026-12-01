/**
 * How much damage does the 16 kHz downsample do to real music?
 *
 * Whisper wants 16 kHz. The app reaches it from the AudioContext's device rate and
 * the audit scripts from the mp3's own rate, which is 44.1 kHz almost always. The
 * old code decimated with no low-pass at all, so everything above 8 kHz folded back
 * into the voice band. This scores that, and the box filter that replaced it, against
 * ffmpeg's swr — a windowed-sinc resampler that filters properly — as the reference for
 * what 16 kHz audio of this material should look like. (soxr would do as well but is not
 * compiled into every ffmpeg build, including the one this was written on.)
 *
 * Why a reference resampler rather than alignment accuracy: this measures the signal,
 * not the pipeline, so it needs no LRC truth and no Whisper run, and it is stable
 * across model and tuner changes. The end-to-end alignment figure lives in the ledger.
 *
 * Prints sample rates and decibels only — never lyric text or transcript content
 * (ADR-0004).
 *
 *   npx tsx scripts/resample-fidelity.mjs
 *
 * Needs ffmpeg on PATH and the local (untracked) mp3s in public/e2e. Songs that are
 * absent are reported and skipped rather than silently dropped.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MPEGDecoder } from 'mpg123-decoder'
import { resampleTo16k } from '../src/ai-pipeline/resampleTo16k.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SONGS = ['veil', 'guitar', 'stranger', 'recollect', 'akfg', 'going-my-way']

/** What the code did before: pick a sample, filter nothing. Kept for the contrast. */
function nearestNeighbour(data, fromRate) {
  const ratio = fromRate / 16_000
  const out = new Float32Array(Math.floor(data.length / ratio))
  for (let i = 0; i < out.length; i++) out[i] = data[Math.floor(i * ratio)]
  return out
}

/** The box filter that was the first attempt at this fix, kept so the table records
 *  why it was rejected: it scores worse than no filter at all, because the passband it
 *  destroys outweighs the aliases it removes. */
function boxFilter(data, fromRate) {
  if (fromRate === 16_000) return data
  const ratio = fromRate / 16_000
  const out = new Float32Array(Math.floor(data.length / ratio))
  for (let i = 0; i < out.length; i++) {
    const start = i * ratio
    const end = (i + 1) * ratio
    let sum = 0
    let n = 0
    for (let j = Math.floor(start); j < end && j < data.length; j++) { sum += data[j]; n++ }
    out[i] = n ? sum / n : (data[Math.floor(start)] ?? 0)
  }
  return out
}

const rms = (d, from = 0, to = d.length) => {
  let s = 0
  for (let i = from; i < to; i++) s += d[i] * d[i]
  return Math.sqrt(s / Math.max(1, to - from))
}

/**
 * Error of `cand` against `ref`, in dB relative to the reference's own level.
 *
 * Two confounds have to go first or they swamp the thing being measured:
 *
 * - **Gain.** ffmpeg's `-ac 1` downmix does not use the same scale as averaging the
 *   channels here; measured at 0.7033, near 1/sqrt(2). Left in, that mismatch alone
 *   reads as about -10 dB of "error" for every resampler and hides the difference
 *   between them completely. The least-squares gain is divided out.
 * - **Delay.** mp3 carries an encoder delay of roughly 530-580 samples, which ffmpeg
 *   trims and the decoder here does not necessarily. The best offset is found by
 *   correlation over a wide window rather than assumed to be small.
 *
 * What is left is the spectral difference, which is what aliasing shows up in.
 */
function errorDb(cand, ref) {
  const n = Math.min(cand.length, ref.length)
  const pad = 1024
  if (n <= 2 * pad) return NaN

  // Delay: correlate a mid-signal slice across a window wide enough for mp3 delay.
  const slice = Math.min(1 << 15, n - 2 * pad)
  const mid = Math.floor((n - slice) / 2)
  let bestOff = 0
  let bestCorr = -Infinity
  for (let off = -2048; off <= 2048; off++) {
    let sum = 0
    for (let i = 0; i < slice; i++) {
      const b = ref[mid + i + off]
      if (b === undefined) continue
      sum += cand[mid + i] * b
    }
    if (sum > bestCorr) { bestCorr = sum; bestOff = off }
  }

  // Gain: the scalar g minimising |g*cand - ref| is <cand,ref>/<cand,cand>.
  let dot = 0
  let energy = 0
  for (let i = pad; i < n - pad; i++) {
    const a = cand[i]
    const b = ref[i + bestOff]
    if (b === undefined) continue
    dot += a * b
    energy += a * a
  }
  const gain = energy > 0 ? dot / energy : 1

  let sum = 0
  let count = 0
  let refEnergy = 0
  for (let i = pad; i < n - pad; i++) {
    const b = ref[i + bestOff]
    if (b === undefined) continue
    const e = gain * cand[i] - b
    sum += e * e
    refEnergy += b * b
    count++
  }
  if (!count) return NaN
  return 20 * Math.log10(Math.sqrt(sum / count) / Math.sqrt(refEnergy / count))
}

function decodeMono(mp3) {
  const decoder = new MPEGDecoder()
  return decoder.ready.then(() => {
    const { channelData, sampleRate } = decoder.decode(new Uint8Array(readFileSync(mp3)))
    decoder.free()
    const length = channelData[0].length
    const mono = new Float32Array(length)
    for (const ch of channelData) for (let i = 0; i < length; i++) mono[i] += ch[i] / channelData.length
    return { mono, sampleRate }
  })
}

function referenceResample(mp3) {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'quiet', '-i', mp3, '-ac', '1',
     '-af', 'aresample=16000:resampler=swr:filter_size=64:cutoff=0.95',
     '-f', 'f32le', '-'],
    { maxBuffer: 1 << 30 },
  )
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2)
}

console.log('Error against an ffmpeg windowed-sinc resample at 16 kHz mono. Lower is closer to correct.\n')
console.log('song             rate     no filter    box (rejected)    windowed-sinc')
console.log('-'.repeat(76))

const rows = []
const missing = []
for (const name of SONGS) {
  const mp3 = join(root, 'public/e2e', `${name}.mp3`)
  if (!existsSync(mp3)) { missing.push(name); continue }

  const { mono, sampleRate } = await decodeMono(mp3)
  const ref = referenceResample(mp3)
  const none = errorDb(nearestNeighbour(mono, sampleRate), ref)
  const box = errorDb(boxFilter(mono, sampleRate), ref)
  const sinc = errorDb(resampleTo16k(mono, sampleRate), ref)
  rows.push([name, sampleRate, none, box, sinc])
  console.log(
    `${name.padEnd(16)} ${String(sampleRate).padEnd(8)} ${none.toFixed(1).padStart(7)} dB` +
    `${box.toFixed(1).padStart(14)} dB ${sinc.toFixed(1).padStart(14)} dB`,
  )
}

if (rows.length) {
  const mean = (i) => rows.reduce((s, r) => s + r[i], 0) / rows.length
  console.log('-'.repeat(76))
  console.log(
    `mean (n=${rows.length})${' '.repeat(7)} ${mean(2).toFixed(1).padStart(7)} dB` +
    `${mean(3).toFixed(1).padStart(14)} dB ${mean(4).toFixed(1).padStart(14)} dB`,
  )
}
if (missing.length) console.log(`\nskipped, audio not present locally: ${missing.join(', ')}`)
if (!rows.length) {
  console.log('\nNothing measured. Put the local mp3s in public/e2e (untracked, see ADR-0004).')
  process.exitCode = 1
}
