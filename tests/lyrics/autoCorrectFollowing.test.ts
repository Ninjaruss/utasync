import { describe, it, expect } from 'vitest'
import { autoCorrectFollowing } from '../../src/lyrics/lineOps'
import type { TimedLine, LineAlignmentQuality } from '../../src/core/types'

const L = (startTime: number, original = 'x'): TimedLine => ({ startTime, endTime: startTime + 2, original, translation: '' })

describe('autoCorrectFollowing', () => {
  const lines = () => [L(0), L(5), L(10), L(15)]

  it('shifts the drifted (uncertain) lines after the corrected one, by the same delta', () => {
    // Line 0 was just corrected +1s; lines 1 and 2 drifted with it, line 3 is confident.
    const q: LineAlignmentQuality[] = ['good', 'needs_review', 'needs_review', 'good']
    const out = autoCorrectFollowing(lines(), 0, 1, q)
    expect(out[1].startTime).toBe(6)
    expect(out[2].startTime).toBe(11)
  })

  it('STOPS at the first already-confident line — never touches correctly-aligned lines', () => {
    const q: LineAlignmentQuality[] = ['good', 'needs_review', 'good', 'needs_review']
    const out = autoCorrectFollowing(lines(), 0, 1, q)
    expect(out[1].startTime).toBe(6)  // drifted → corrected
    expect(out[2].startTime).toBe(10) // confident → untouched (boundary)
    expect(out[3].startTime).toBe(15) // past the boundary → untouched
  })

  it('propagates through approximate lines too, only stopping at good', () => {
    const q: LineAlignmentQuality[] = ['good', 'approximate', 'needs_review', 'good']
    const out = autoCorrectFollowing(lines(), 0, -1, q)
    expect(out[1].startTime).toBe(4)
    expect(out[2].startTime).toBe(9)
    expect(out[3].startTime).toBe(15)
  })

  it('does nothing without a quality signal (avoids unintended changes on manual songs)', () => {
    const out = autoCorrectFollowing(lines(), 0, 1, undefined)
    expect(out).toEqual(lines())
  })

  it('does nothing for a zero delta', () => {
    const q: LineAlignmentQuality[] = ['good', 'needs_review', 'needs_review', 'good']
    expect(autoCorrectFollowing(lines(), 0, 0, q)).toEqual(lines())
  })

  it('leaves the corrected line itself and earlier lines untouched', () => {
    const q: LineAlignmentQuality[] = ['needs_review', 'good', 'needs_review', 'needs_review']
    const out = autoCorrectFollowing(lines(), 1, 2, q)
    expect(out[0].startTime).toBe(0) // earlier line untouched
    expect(out[1].startTime).toBe(5) // the corrected line itself is not re-shifted here
    expect(out[2].startTime).toBe(12)
    expect(out[3].startTime).toBe(17)
  })

  it('returns a new array and keeps timing monotonic', () => {
    const q: LineAlignmentQuality[] = ['good', 'needs_review', 'needs_review', 'needs_review']
    const input = lines()
    const out = autoCorrectFollowing(input, 0, 1, q)
    expect(out).not.toBe(input)
    for (let i = 1; i < out.length; i++) expect(out[i].startTime).toBeGreaterThanOrEqual(out[i - 1].startTime)
  })
})
