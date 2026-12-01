/**
 * Resample mono PCM to the 16 kHz Whisper expects, with a windowed-sinc filter.
 *
 * Audio reaches the app at the AudioContext's device rate (`decodeAudioData`) and the
 * audit scripts at the mp3's own rate — 48 kHz for every song in the local corpus,
 * 44.1 kHz for plenty of interfaces, Bluetooth outputs and mp3s in the wild.
 *
 * This used to pick `data[floor(i * ratio)]` and filter nothing. Decimating without a
 * low-pass folds every frequency above the output Nyquist (8 kHz here) back down into
 * the band the voice occupies, so the aliases land on top of the signal Whisper is
 * reading. Picking every third sample of 48 kHz audio folds 8-24 kHz into 0-8 kHz;
 * the whole-number ratio does not save it, which is worth saying because the corpus
 * that first showed the damage is entirely 48 kHz.
 *
 * ## Why a sinc rather than averaging
 *
 * Averaging each output sample's input window — a box filter — was the first fix, and
 * it does suppress aliases. But a box is a poor low-pass: it rolls off the passband
 * badly (3.8 dB down at 6 kHz, inside the band Whisper uses) while still leaving
 * 9-15 dB of stopband energy. Scored against a real resampler on six songs it came out
 * *worse* than no filter at all, because the passband it destroys outweighs the aliases
 * it removes. A windowed-sinc gives both: a flat passband and a deep stopband.
 *
 * Error against an ffmpeg windowed-sinc resample, mean over 6 songs
 * (`scripts/resample-fidelity.mjs`, ledger L72):
 *
 * | no filter (old) | box filter | this     |
 * | --------------- | ---------- | -------- |
 * | -19.7 dB        | -15.8 dB   | -42.5 dB |
 *
 * All six songs agree; the spread is -39.2 to -44.8 dB. Note what this does and does
 * not establish: it is a signal-fidelity measurement, so it says the resampled audio
 * is far closer to correct. It is NOT an alignment-accuracy claim. No song in
 * `benchmarks/sync` can certify one — the single human-onsets annotation is still
 * `draft` rather than `adjudicated`, akfg is `coarse-captions` which ADR-0006 bars,
 * and the rest are `unverified-lrc`, which CLAUDE.md rule 1 says is not truth.
 *
 * ## The two constants
 *
 * `ZERO_CROSSINGS` sets the filter length. Error falls monotonically with it — 4 taps
 * per zero crossing gives -30.2 dB, 8 gives -35.5, 16 gives -42.8, 32 gives -73.8 —
 * at a cost linear in length (1.9 s for a 3.7-minute song at 16, on an M-series Mac,
 * against the 1.4x of audio length Demucs already spends). 16 is where it stops
 * mattering: a 128 kb/s mp3 carries its own coding noise around -30 to -40 dB in band,
 * so resampling error below that is buried by the source. Going longer buys precision
 * the input does not have.
 *
 * `CUTOFF` places the passband edge at 0.95 of Nyquist, leaving a 5% transition band
 * (7.6 kHz of the 8 kHz available). Measured alternatives scored worse — 0.90 gives
 * -34.1 dB, 0.98 gives -37.9, 1.0 gives -34.7 — but that comparison is confounded:
 * the reference it is scored against uses 0.95 too, so matching it is rewarded. Read
 * the 0.95 as a conventional transition band that the measurement does not contradict,
 * not as an independently optimised value.
 */

/** Taps per zero crossing of the sinc. See the note on constants above. */
const ZERO_CROSSINGS = 16
/** Passband edge as a fraction of the limiting Nyquist. */
const CUTOFF = 0.95
/** Fractional-delay buckets. Only phase 0 is used at whole-number ratios. */
const PHASES = 64

const TARGET_RATE = 16_000

/** Blackman window over [0, 1]; its sidelobes are low enough for this to be a usable
 *  low-pass without designing a filter per rate. */
function blackman(t: number): number {
  return 0.42 - 0.5 * Math.cos(2 * Math.PI * t) + 0.08 * Math.cos(4 * Math.PI * t)
}

/** One windowed-sinc kernel per fractional phase, each normalised to unity gain so the
 *  resample cannot change the signal's level. */
function buildKernels(cyclesPerSample: number, half: number): Float32Array[] {
  const kernels: Float32Array[] = []
  for (let p = 0; p < PHASES; p++) {
    const frac = p / PHASES
    const taps = new Float32Array(2 * half + 1)
    let sum = 0
    for (let k = -half; k <= half; k++) {
      const x = k - frac
      const theta = 2 * Math.PI * cyclesPerSample * x
      const sinc = theta === 0 ? 1 : Math.sin(theta) / theta
      const value = sinc * blackman((k + half) / (2 * half))
      taps[k + half] = value
      sum += value
    }
    if (sum !== 0) for (let k = 0; k < taps.length; k++) taps[k] /= sum
    kernels.push(taps)
  }
  return kernels
}

export function resampleTo16k(data: Float32Array, fromRate: number): Float32Array {
  if (fromRate === TARGET_RATE || data.length === 0) return data

  const ratio = fromRate / TARGET_RATE
  const outLength = Math.floor(data.length / ratio)
  if (outLength === 0) return new Float32Array(0)

  // Downsampling is limited by the OUTPUT Nyquist, upsampling by the input's. Taking
  // the larger ratio covers both, so asking this to upsample interpolates rather than
  // filtering away signal that is legitimately there.
  const cyclesPerSample = (0.5 * CUTOFF) / Math.max(1, ratio)
  const half = Math.ceil(ZERO_CROSSINGS / (2 * cyclesPerSample))
  const kernels = buildKernels(cyclesPerSample, half)

  const out = new Float32Array(outLength)
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio
    const base = Math.floor(pos)
    const kernel = kernels[Math.min(PHASES - 1, Math.floor((pos - base) * PHASES))]
    let acc = 0
    // Near the ends part of the kernel hangs off the signal. Those taps are dropped,
    // which is a mild taper over the first and last few milliseconds — cheaper than
    // mirroring in edge content that was never recorded.
    const from = Math.max(-half, -base)
    const to = Math.min(half, data.length - 1 - base)
    for (let k = from; k <= to; k++) acc += data[base + k] * kernel[k + half]
    out[i] = acc
  }

  return out
}
