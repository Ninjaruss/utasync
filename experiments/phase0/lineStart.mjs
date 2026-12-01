/**
 * Arm C's line-start read-out.
 *
 * Gate: experiments/phase0/spikes/2026-11-23-arm-c-line-start-readout.md
 *
 * Arm C reads a line's start off its FIRST token, which ledger L60 measured as the single least
 * reliable token in the line: CTC may emit it many seconds early, inside the previous line's
 * audio, at almost no cost to the path. Every later token of the same line was correct.
 *
 * A line's own token spacing is the scale that exposes it. If the gap between two of a line's
 * leading tokens is many times the line's internal rate, the tokens before that gap are not part
 * of the line as sung. This needs no truth and no audio -- only the times the aligner returned --
 * which is why it can also serve as a confidence flag.
 */

/**
 * Measured on canonical medleys 01-06 only, then frozen. See the spike document; ledger L61
 * records what was measured.
 *
 * The first values I guessed (K 5, ABS_MIN 0.75 s) fixed the one latch on development and broke
 * two lines that were already right, which is what ABS_MIN decides: a line's leading tokens are
 * genuinely separated by a breath or a held note, and 0.75 s called that a latch.
 *
 * Development separates the two populations cleanly:
 *   - within-line pauses that must NOT be corrected: 0.78 s (medley-06 line 4, true error 0.09 s)
 *     and 1.82 s (medley-04 line 2, true error 0.01 s)
 *   - the latch that must be corrected: 5.80 s (medley-05 line 2, true error 5.81 s)
 * ABS_MIN 3.0 s sits in that gap with ~1.6x margin over the largest benign pause and ~1.9x
 * under the latch. RATIO still guards a genuinely slow line, where 4x the body rate exceeds 3 s.
 * K 3 bounds the damage: the observed latch ran 2 tokens, so 3 covers it without licensing the
 * read-out to eat half a line.
 */
export const K = 3 // how many leading tokens may be discarded
export const ABS_MIN = 3.0 // seconds; below this a leading gap is singing, not a latch
export const RATIO = 4 // a leading gap must also exceed this multiple of the line's body spacing

export function median(xs) {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const i = s.length >> 1
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2
}

/**
 * times: every token time of ONE line, in order.
 * Returns { start, flagged, dropped } -- `dropped` is how many leading tokens were discarded.
 *
 * `flagged` means "this line's leading tokens disagreed with its own rate", which is the same
 * evidence the correction is made on. A flagged line is one to show a user as uncertain.
 */
export function lineStart(times, { k = K, absMin = ABS_MIN, ratio = RATIO } = {}) {
  if (!times || times.length === 0) return { start: null, flagged: true, dropped: 0 }
  if (times.length < 2) return { start: times[0], flagged: true, dropped: 0 }

  const gaps = []
  for (let i = 0; i + 1 < times.length; i++) gaps.push(times[i + 1] - times[i])

  // The largest gap among the leading tokens. Searching the LARGEST rather than the first is the
  // correction L60 recorded: medley-05 latched two tokens early together, so the token-1-to-2 gap
  // read a perfectly ordinary 0.12 s and only the token-2-to-3 gap showed the 5.8 s jump.
  const limit = Math.min(k, gaps.length)
  let j = -1
  let worst = 0
  for (let i = 0; i < limit; i++) {
    if (gaps[i] > worst) {
      worst = gaps[i]
      j = i
    }
  }

  // The rate is estimated from the line's BODY -- the gaps past the leading window -- not from
  // every gap. Including the window makes the test eat itself: a two-token line has one gap, so
  // that gap IS the median, `ratio * m` is enormous, and a 25 s leap between a line's only two
  // tokens reads as normal. With no body to measure, there is no rate and only the absolute
  // floor applies.
  const bodyGaps = gaps.slice(limit)
  const m = bodyGaps.length > 0 ? median(bodyGaps) : null
  const threshold = m === null ? absMin : Math.max(absMin, ratio * m)
  if (j >= 0 && worst > threshold) {
    return { start: times[j + 1], flagged: true, dropped: j + 1 }
  }
  return { start: times[0], flagged: false, dropped: 0 }
}
