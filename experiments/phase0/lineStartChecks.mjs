/**
 * Checks for the gap-anchored line-start read-out, on token sequences taken from the real
 * failures ledger L54 recorded and on cases constructed to break it.
 *
 * Run: node experiments/phase0/lineStartChecks.mjs
 */
import { lineStart, median } from './lineStart.mjs'

let failures = 0
const check = (name, fn) => {
  try {
    fn()
    console.log(`  ok   ${name}`)
  } catch (e) {
    failures++
    console.log(`  FAIL ${name}\n       ${e.message}`)
  }
}
const near = (got, want, tol, what) => {
  if (got === null || Math.abs(got - want) > tol) throw new Error(`${what}: got ${got} want ~${want}`)
}

// A line sung at ~0.3 s per token, starting at `t0`.
const body = (t0, n = 12, step = 0.3) => Array.from({ length: n }, (_, i) => Number((t0 + i * step).toFixed(3)))

console.log('lineStart — the five real failures from L54')

// Each case below is the measured token sequence of a line arm C got wrong, with its true onset.
// The read-out must recover the truth from the times alone.
const real = [
  { name: 'medley-14 line 1 (one token 9.0 s early)', times: [13.5, ...body(22.92)], truth: 22.5 },
  { name: 'medley-17 line 1 (one token 8.7 s early)', times: [22.2, ...body(31.82)], truth: 30.93 },
  { name: 'medley-11 line 1 (two tokens 12.8 s early)', times: [22.28, 22.48, ...body(35.5)], truth: 35.09 },
  { name: 'medley-09 line 4 (two tokens 12.9 s early)', times: [75.52, 76.08, ...body(89.1)], truth: 88.38 },
  { name: 'medley-05 line 2 (two tokens 5.8 s early)', times: [23.76, 23.88, ...body(29.68)], truth: 29.57 },
]
for (const c of real) {
  check(c.name, () => {
    const r = lineStart(c.times)
    near(r.start, c.truth, 1.0, 'start')
    if (!r.flagged) throw new Error('a corrected line must be flagged')
    if (r.dropped < 1) throw new Error(`expected to drop leading tokens, dropped ${r.dropped}`)
  })
}

console.log('lineStart — must not touch a line that is already right')

check('an ordinary line is returned unchanged and unflagged', () => {
  const t = body(10)
  const r = lineStart(t)
  near(r.start, 10, 1e-9, 'start')
  if (r.flagged) throw new Error('must not flag an ordinary line')
  if (r.dropped !== 0) throw new Error('must not drop from an ordinary line')
})

check('a slow line is not corrected just for being slow', () => {
  // Every gap is 1.2 s -- four times the usual rate, but UNIFORM, so no token is an outlier.
  const t = body(10, 12, 1.2)
  const r = lineStart(t)
  near(r.start, 10, 1e-9, 'start')
  if (r.flagged) throw new Error('a uniformly slow line has no leading outlier')
})

check('a held first note (melisma) is not mistaken for a latch', () => {
  // A sung line can open on a long vowel: one 0.7 s gap, then the usual rate. Below ABS_MIN.
  const r = lineStart([10, 10.7, ...body(11.0)])
  near(r.start, 10, 1e-9, 'start')
  if (r.flagged) throw new Error('a 0.7 s opening is singing, not a latch')
})

// The two development lines that the first constants broke. Both are correct as the baseline
// reads them, so the read-out must leave them alone. These are the cases ABS_MIN exists for.
check('a 1.82 s within-line pause is not a latch (medley-04 line 2)', () => {
  const t = [39.54, 39.68, 40.18, 40.38, 42.2, 42.34, 42.52, 42.76, ...body(43.0, 10, 0.2)]
  const r = lineStart(t)
  near(r.start, 39.54, 1e-9, 'start')
  if (r.flagged) throw new Error('a 1.82 s breath must not be corrected')
})

check('a 0.78 s within-line pause is not a latch (medley-06 line 4)', () => {
  const t = [67.4, 67.72, 68, 68.32, 68.68, 69.46, 69.6, 69.94, ...body(70.2, 10, 0.2)]
  const r = lineStart(t)
  near(r.start, 67.4, 1e-9, 'start')
  if (r.flagged) throw new Error('a 0.78 s pause must not be corrected')
})

check('a large gap LATER in the line is ignored', () => {
  // Only the leading K tokens are candidates: a mid-line pause must not move the start.
  const t = [...body(10, 6), ...body(40, 6)]
  const r = lineStart(t)
  near(r.start, 10, 1e-9, 'start')
  if (r.flagged) throw new Error('a gap past the leading window is not a latch')
})

console.log('lineStart — edges')

check('a single-token line is returned as-is, and flagged', () => {
  const r = lineStart([7.5])
  near(r.start, 7.5, 1e-9, 'start')
  if (!r.flagged) throw new Error('a one-token line cannot be checked, so it must be flagged')
})

check('an empty line has no start rather than a zero one', () => {
  const r = lineStart([])
  if (r.start !== null) throw new Error(`expected null, got ${r.start}`)
  if (!r.flagged) throw new Error('must be flagged')
})

check('a two-token line with a huge gap drops the first', () => {
  const r = lineStart([5, 30])
  near(r.start, 30, 1e-9, 'start')
  if (r.dropped !== 1) throw new Error(`dropped ${r.dropped}`)
})

check('never drops more than K tokens', () => {
  // Pathological: every leading gap is huge. The read-out must not walk off into the line.
  const r = lineStart([1, 10, 20, 30, 40, 50, 60, ...body(70)])
  if (r.dropped > 5) throw new Error(`dropped ${r.dropped}, more than K`)
})

check('the returned start is always one of the line’s own token times', () => {
  for (const c of real) {
    const r = lineStart(c.times)
    if (!c.times.includes(r.start)) throw new Error(`${r.start} is not a token time of ${c.name}`)
  }
})

console.log('median')

check('median of an even and an odd set', () => {
  if (median([3, 1, 2]) !== 2) throw new Error('odd')
  if (median([4, 1, 2, 3]) !== 2.5) throw new Error('even')
  if (median([]) !== null) throw new Error('empty')
})

console.log(failures === 0 ? '\nall checks passed' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
