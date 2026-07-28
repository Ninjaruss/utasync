import { describe, it, expect } from 'vitest'
import { lineLoopWindow } from '../../src/lyrics/lineTiming'

describe('lineLoopWindow', () => {
  it('gives a normal line a lead-in and a tail around its start', () => {
    expect(lineLoopWindow(10, 12, 180)).toEqual({ a: 8, b: 12 })
  })

  it('keeps a minimum tail for very short lines (fast retry)', () => {
    expect(lineLoopWindow(10, 10.4, 180)).toEqual({ a: 8, b: 12 }) // tail floored to 2s
  })

  it('scales the tail up for long lines but caps it', () => {
    // 10s line → tail capped at 4s, not the full length.
    expect(lineLoopWindow(10, 20, 180)).toEqual({ a: 8, b: 14 })
  })

  it('clamps the lead-in at the song start', () => {
    expect(lineLoopWindow(1, 3, 180)).toEqual({ a: 0, b: 3 })
  })

  it('clamps the tail at the song end so the A/B loop can actually wrap', () => {
    // Without clamping, b would be 180.5 > duration and the loop would never wrap.
    expect(lineLoopWindow(178.5, 180, 180)).toEqual({ a: 176.5, b: 180 })
  })

  it('handles an untimed line (end === start) with the minimum tail', () => {
    expect(lineLoopWindow(30, 30, 180)).toEqual({ a: 28, b: 32 })
  })

  it('never returns an inverted or degenerate window', () => {
    const w = lineLoopWindow(180, 180, 180) // line pinned at the very end
    expect(w.b).toBeGreaterThan(w.a)
    expect(w.b).toBeLessThanOrEqual(180)
  })

  it('leaves the tail unclamped when duration is unknown (0)', () => {
    expect(lineLoopWindow(10, 12, 0)).toEqual({ a: 8, b: 12 })
  })
})
