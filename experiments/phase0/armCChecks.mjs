/**
 * Checks for arm C's forced aligner, on posteriors whose correct answer is known by construction.
 *
 * A wrong Viterbi does not crash: it returns plausible times that are quietly wrong, and the
 * scored result would look like an accuracy finding. So the aligner is pinned here before it is
 * ever pointed at audio.
 *
 * Run: node experiments/phase0/armCChecks.mjs
 */
import { forcedAlign, quantiles, scoreAgainstTruth } from './armC.mjs'

let failures = 0
function check(name, fn) {
  try {
    fn()
    console.log(`  ok   ${name}`)
  } catch (e) {
    failures++
    console.log(`  FAIL ${name}\n       ${e.message}`)
  }
}
function eq(got, want, what = '') {
  const a = JSON.stringify(got)
  const b = JSON.stringify(want)
  if (a !== b) throw new Error(`${what} got ${a} want ${b}`)
}

const BLANK = 0

/** Build a T x V posterior from a per-frame "intended" token: that token gets ~1, the rest ~0. */
function posteriorFromTruth(intended, vocab) {
  return intended.map((v) => {
    const row = new Float32Array(vocab).fill(Math.log(1e-6))
    row[v] = Math.log(1 - 1e-6 * (vocab - 1))
    return row
  })
}

console.log('forcedAlign')

check('finds the one path through an unambiguous posterior', () => {
  // frames:   b b 1 1 b 2 2 b 3 b
  const intended = [0, 0, 1, 1, 0, 2, 2, 0, 3, 0]
  const frames = posteriorFromTruth(intended, 4)
  eq(Array.from(forcedAlign(frames, [1, 2, 3], BLANK)), [2, 5, 8])
})

check('places a token at frame 0 when the audio starts on it', () => {
  const frames = posteriorFromTruth([1, 1, 0, 2, 2], 3)
  eq(Array.from(forcedAlign(frames, [1, 2], BLANK)), [0, 3])
})

check('requires a blank between two identical tokens, and finds it', () => {
  // A doubled token cannot be emitted by adjacent frames: CTC would collapse it to one.
  const frames = posteriorFromTruth([1, 0, 1, 0], 2)
  eq(Array.from(forcedAlign(frames, [1, 1], BLANK)), [0, 2])
})

check('separates two identical tokens even when the posterior would rather not', () => {
  // Every frame prefers token 1. The only legal path for [1,1] still puts a blank between them,
  // so the second token cannot start before frame 2.
  const frames = posteriorFromTruth([1, 1, 1, 1], 2)
  const got = forcedAlign(frames, [1, 1], BLANK)
  if (!(got[1] > got[0])) throw new Error(`second token must start later, got ${Array.from(got)}`)
  if (got[1] - got[0] < 2) throw new Error(`need a blank between them, got ${Array.from(got)}`)
})

check('is monotonic over a long sequence', () => {
  const tokens = Array.from({ length: 30 }, (_, i) => 1 + (i % 5))
  const intended = []
  for (const t of tokens) intended.push(0, t, t)
  const frames = posteriorFromTruth(intended, 6)
  const got = Array.from(forcedAlign(frames, tokens, BLANK))
  for (let i = 1; i < got.length; i++) {
    if (got[i] <= got[i - 1]) throw new Error(`not monotonic at ${i}: ${got.slice(i - 2, i + 2)}`)
  }
  eq(got[0], 1, 'first token frame')
})

check('ignores a loud distractor token the text does not contain', () => {
  // Frames 2-3 are mostly token 9, which the text does not contain, and blank is the best of the
  // options that ARE in the lattice. The path must therefore spend those frames on blank and
  // start token 2 at frame 4.
  //
  // The first version of this test made tokens 1, 2 and blank all equally improbable on the
  // distractor frames and asserted [1, 4]. That expectation was unjustified: with the three
  // lattice options tied, a path that starts token 2 at frame 2 scores exactly the same, so
  // several answers were optimal and the assertion was really testing a tie-break. A test whose
  // expected value is one of several equally correct ones measures nothing.
  const vocab = 10
  const frames = [0, 1, null, null, 2, 0].map((v, i) => {
    const row = new Float32Array(vocab).fill(Math.log(1e-6))
    if (v === null) {
      row[9] = Math.log(0.69) // loud, and not in the text
      row[BLANK] = Math.log(0.3) // the best option the lattice actually offers
    } else {
      row[v] = Math.log(1 - 1e-6 * (vocab - 1))
    }
    return row
  })
  eq(Array.from(forcedAlign(frames, [1, 2], BLANK)), [1, 4])
})

check('refuses rather than guesses when the text cannot fit the audio', () => {
  const frames = posteriorFromTruth([1, 0], 3)
  let threw = false
  try {
    forcedAlign(frames, [1, 2, 1, 2, 1, 2], BLANK)
  } catch {
    threw = true
  }
  if (!threw) throw new Error('a text longer than the audio must throw, not return times')
})

check('refuses an empty token sequence', () => {
  let threw = false
  try {
    forcedAlign(posteriorFromTruth([0], 2), [], BLANK)
  } catch {
    threw = true
  }
  if (!threw) throw new Error('expected a throw')
})

check('recovers planted onsets to the frame, on a 500-frame posterior', () => {
  // The decisive one: plant three words at known frames, with silence between, and require the
  // aligner to return those frames exactly.
  const vocab = 5
  const plant = [
    { at: 40, tokens: [1, 2] },
    { at: 150, tokens: [3, 1] },
    { at: 400, tokens: [4] },
  ]
  const intended = new Array(500).fill(BLANK)
  for (const p of plant) p.tokens.forEach((tk, i) => (intended[p.at + i * 3] = tk))
  const frames = posteriorFromTruth(intended, vocab)
  const tokens = plant.flatMap((p) => p.tokens)
  const got = Array.from(forcedAlign(frames, tokens, BLANK))
  eq([got[0], got[2], got[4]], [40, 150, 400], 'planted onsets')
})

console.log('scoreAgainstTruth')

check('scores only lines the truth knows, and counts the rest', () => {
  const result = {
    lines: [
      { sheetIndex: 0, textHash: 'a', start: 1.0 },
      { sheetIndex: 1, textHash: 'b', start: null },
      { sheetIndex: 2, textHash: 'c', start: 9.0 },
    ],
  }
  const annotation = {
    lines: [
      { textHash: 'a', onset: 1.5, excluded: false },
      { textHash: 'b', onset: 2.0, excluded: false },
      { textHash: 'z', onset: 3.0, excluded: false },
    ],
  }
  const s = scoreAgainstTruth(result, annotation)
  eq(s.scored, 1, 'scored')
  eq(s.missing, 1, 'missing')
  eq(s.unmatched, 1, 'unmatched')
  if (Math.abs(s.errors[0].error - 0.5) > 1e-9) throw new Error(`error ${s.errors[0].error}`)
})

check('excludes a line the annotation excluded', () => {
  const s = scoreAgainstTruth(
    { lines: [{ sheetIndex: 0, textHash: 'a', start: 1 }] },
    { lines: [{ textHash: 'a', onset: 1, excluded: true }] },
  )
  eq(s.scored, 0, 'scored')
  eq(s.unmatched, 1, 'unmatched')
})

console.log('quantiles')

check('p50 and p90 of a known set', () => {
  const q = quantiles([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  eq(q.n, 10, 'n')
  eq(q.worst, 10, 'worst')
  if (!(q.p50 >= 5 && q.p50 <= 6)) throw new Error(`p50 ${q.p50}`)
  if (!(q.p90 >= 9 && q.p90 <= 10)) throw new Error(`p90 ${q.p90}`)
})

check('an empty set has no quantiles rather than zero ones', () => {
  eq(quantiles([]), { n: 0, p50: null, p90: null, worst: null, mean: null })
})

console.log(failures === 0 ? '\nall checks passed' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
