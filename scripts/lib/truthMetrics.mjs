/**
 * Honest alignment-accuracy metrics against human-synced LRC ground truth.
 *
 * Deliberately NOT the offset-normalized number the old lrc-truth.test.ts
 * reported. That test subtracted a per-song median offset derived from the
 * aligner's OWN char-LCS matcher, which cancels any whole-song constant lag —
 * a real, user-visible defect (the highlight lands a fixed amount late) scored
 * as ~0 error. Here we report:
 *
 *   raw    : |line.startTime - truth|            (absolute sync — what the listener feels)
 *   offset : median(line.startTime - truth)      (the constant lag itself — a defect if large)
 *   norm   : |line.startTime - truth - offset|   (shape error after removing ONE best shift)
 *
 * plus within-0.5s COVERAGE (fraction of lines the listener would call "on"),
 * which a median-based percentile cannot game. `quarantine` is an explicit,
 * human-chosen set of sheet-row indices known to be un-anchorable at source
 * (e.g. an alternate-take chorus with no transcript evidence anywhere); those
 * rows are excluded from the `anchorable` block but kept in the `all` block so
 * the tail can never silently grow.
 */

function pctile(sortedAsc, p) {
  if (!sortedAsc.length) return 0
  return sortedAsc[Math.min(sortedAsc.length - 1, Math.floor(p * sortedAsc.length))]
}
function median(xs) {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

/** Summarize a list of absolute errors (seconds). */
function summarize(absErrs) {
  const s = [...absErrs].sort((a, b) => a - b)
  const n = s.length
  const within = (t) => (n ? s.filter((e) => e <= t).length / n : 0)
  return {
    n,
    p50: Number(pctile(s, 0.5).toFixed(3)),
    p90: Number(pctile(s, 0.9).toFixed(3)),
    max: Number((s[s.length - 1] ?? 0).toFixed(3)),
    over1: s.filter((e) => e > 1).length,
    over3: s.filter((e) => e > 3).length,
    within05: Number(within(0.5).toFixed(3)),
    within1: Number(within(1).toFixed(3)),
  }
}

/**
 * @param lines      TimedLine[] — final aligner output (uses .startTime)
 * @param truthTime  (number|null)[] — human LRC start per sheet row, null where unmatched
 * @param opts.quarantine  Iterable<number> of sheet-row indices to exclude from `anchorable`
 * @returns { offset, all, anchorable, quarantined:{n} }  where all/anchorable each carry
 *          { raw:<summary>, norm:<summary> } and summary is from summarize().
 */
export function computeTruthMetrics(lines, truthTime, opts = {}) {
  const quarantine = new Set(opts.quarantine ?? [])
  const signedAll = []
  const signedAnchor = []
  for (let i = 0; i < lines.length; i++) {
    const t = truthTime[i]
    if (t == null) continue
    const e = lines[i].startTime - t
    signedAll.push(e)
    if (!quarantine.has(i)) signedAnchor.push(e)
  }
  const offset = median(signedAll)
  const block = (signed) => ({
    raw: summarize(signed.map(Math.abs)),
    norm: summarize(signed.map((e) => Math.abs(e - offset))),
  })
  return {
    offset: Number(offset.toFixed(3)),
    all: block(signedAll),
    anchorable: block(signedAnchor),
    quarantined: { n: signedAll.length - signedAnchor.length },
  }
}
