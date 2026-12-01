import { describe, expect, it } from 'vitest'
import { resampleTo16k } from '../../src/ai-pipeline/resampleTo16k'

/**
 * The bug this pins: the old resampler picked `data[floor(i * ratio)]` and filtered
 * nothing. Decimation without a low-pass folds every frequency above the new Nyquist
 * (8 kHz for 16 kHz output) back down into the audible band, where it lands on top of
 * the voice Whisper is trying to read.
 *
 * A tone above the output Nyquist is the direct probe: picking samples passes it at
 * full strength, disguised as a low frequency.
 *
 * Every figure below is measured, not chosen — see the table in the module doc and
 * `scripts/resample-fidelity.mjs` for the real-audio scores.
 */

const sine = (freq: number, rate: number, seconds: number): Float32Array => {
  const out = new Float32Array(Math.round(rate * seconds))
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / rate)
  return out
}

const rms = (d: Float32Array): number => {
  let sum = 0
  for (let i = 0; i < d.length; i++) sum += d[i] * d[i]
  return d.length ? Math.sqrt(sum / d.length) : 0
}

/** The filter tapers over the first and last few ms where the kernel hangs off the
 *  end of the signal. That is expected, so the steady state is what gets measured. */
const steady = (d: Float32Array): Float32Array => d.subarray(2000, Math.max(2000, d.length - 2000))

/** What the old implementation did, kept only so the tests can show the contrast. */
const nearestNeighbour = (data: Float32Array, fromRate: number): Float32Array => {
  const ratio = fromRate / 16_000
  const out = new Float32Array(Math.floor(data.length / ratio))
  for (let i = 0; i < out.length; i++) out[i] = data[Math.floor(i * ratio)]
  return out
}

/** Amplitude of a tone surviving the resample, relative to its input amplitude. */
const response = (
  freq: number,
  rate: number,
  fn = resampleTo16k,
): number => {
  const input = sine(freq, rate, 0.5)
  return rms(steady(fn(input, rate))) / rms(input)
}

describe('resampleTo16k', () => {
  // 44.1 kHz is the fractional ratio (2.756); 48 kHz is the whole-number ratio 3 and
  // covers the whole local corpus. Both alias without a filter — the integer ratio is
  // not a reprieve, which is the thing that made this bug easy to under-rate.
  describe.each([44_100, 48_000])('at %i Hz', (rate) => {
    it('all but removes tones above the output Nyquist', () => {
      for (const freq of [9_000, 11_000, 15_000, 20_000]) {
        expect(response(freq, rate)).toBeLessThan(0.001) // measured: -78 dB or below
      }
    })

    it('passes those same tones at full strength without the filter, which is the bug', () => {
      for (const freq of [9_000, 11_000, 15_000, 20_000]) {
        // Nothing is removed — the energy just reappears at a lower frequency.
        expect(response(freq, rate, nearestNeighbour)).toBeGreaterThan(0.9)
      }
    })

    it('leaves the voice band alone', () => {
      // The box filter this replaced cost 3.8 dB at 6 kHz. A flat passband is the
      // reason it was replaced, so it is worth pinning tightly.
      for (const freq of [440, 1_000, 3_000, 6_000]) {
        expect(response(freq, rate)).toBeGreaterThan(0.99)
        expect(response(freq, rate)).toBeLessThan(1.01)
      }
    })

    it('rolls off across the transition band rather than falling off a cliff', () => {
      const edge = response(7_000, rate)
      const past = response(7_800, rate)
      expect(edge).toBeGreaterThan(0.85) // measured 0.92
      expect(past).toBeLessThan(edge) // measured 0.33
    })
  })

  it('returns the input untouched when it is already at 16 kHz', () => {
    const input = sine(440, 16_000, 0.1)
    expect(resampleTo16k(input, 16_000)).toBe(input)
  })

  it('produces the expected length and no NaN', () => {
    const input = sine(440, 44_100, 0.3)
    const out = resampleTo16k(input, 44_100)
    expect(out.length).toBe(Math.floor(input.length / (44_100 / 16_000)))
    expect(out.every((v) => Number.isFinite(v))).toBe(true)
  })

  it('does not change the signal level', () => {
    // Unity-gain kernels: a resample must not quietly turn the volume up or down,
    // because everything downstream reads amplitude as vocal activity.
    const input = sine(1_000, 48_000, 0.5)
    expect(rms(steady(resampleTo16k(input, 48_000))) / rms(input)).toBeCloseTo(1, 2)
  })

  it('survives degenerate input', () => {
    expect(resampleTo16k(new Float32Array(0), 44_100).length).toBe(0)
    for (const n of [1, 2, 7, 100]) {
      const out = resampleTo16k(new Float32Array(n).fill(0.5), 44_100)
      expect(out.every((v) => Number.isFinite(v))).toBe(true)
    }
  })

  it('interpolates rather than gutting the signal when asked to upsample', () => {
    // Not a path the app uses, but it should not silently filter away most of the
    // band if some future caller hands it 8 kHz audio.
    const input = sine(440, 8_000, 0.5)
    const out = resampleTo16k(input, 8_000)
    expect(out.length).toBe(input.length * 2)
    expect(rms(steady(out)) / rms(input)).toBeGreaterThan(0.95)
  })
})
