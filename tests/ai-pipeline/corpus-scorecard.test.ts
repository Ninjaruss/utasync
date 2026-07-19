import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { refineAlignmentWithPhrases } from '../../src/lyrics/phraseAlignment'
import { refineMixedLanguageAlignment } from '../../src/ai-pipeline/mixedLanguageAlign'
import { alignLyrics, sanitizeTranscript } from '../../src/ai-pipeline/aligner'
import { computeLineMatchedSpans } from '../../src/ai-pipeline/contentAligner'
import { computeBoundaryMetrics } from '../../scripts/lib/boundaryMetrics.mjs'
import { minLineDuration } from '../../src/lyrics/lineDegeneracy'
import type { TimedLine } from '../../src/core/types'

/**
 * SELF-CONSISTENCY CHANGE-DETECTOR — not a correctness gate. Runs the real
 * phrase-aware alignment over every committed fixture and asserts the metrics
 * never regress past the self-generated snapshot in corpus-baseline.json.
 *
 * IMPORTANT: the boundary metrics here (bnd_early/latestart/late/midword) score
 * the aligned line against computeLineMatchedSpans — the aligner's OWN char-LCS
 * over the same transcript — so a systematically mis-timed aligner that stays
 * consistent with its own matcher scores a perfect zero. These are self-
 * consistency diagnostics, NOT agreement with the singer. The SENIOR accuracy
 * gate that scores against human-synced LRC truth is honest-truth.test.ts
 * (scripts/audit-truth.mjs); trust that over this on any conflict.
 *
 * Use this to catch unintended behavior *changes*, not to certify correctness.
 * If a fix legitimately changes a metric, re-snapshot with:
 *   npx tsx scripts/audit-corpus.mjs --write-baseline
 */
const here = dirname(fileURLToPath(import.meta.url))
const FIXTURES = join(here, 'fixtures')

interface CorpusSong {
  name: string
  lang: 'ja' | 'en' | 'mixed'
  lyrics: string
  transcript: string
  /** Present on mixed two-pass rows: the EN-forced transcript (see audit-corpus.mjs). */
  transcriptEn?: string
}

function loadTranscriptWords(path: string) {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  if (Array.isArray(raw)) {
    return raw.flatMap((w: { word?: string; startTime?: number; endTime?: number }) => {
      const word = (w.word ?? '').trim()
      if (!word || !Number.isFinite(w.startTime) || !Number.isFinite(w.endTime)) return []
      return [{ word, startTime: w.startTime!, endTime: w.endTime! }]
    })
  }
  return (raw.chunks ?? []).flatMap((c: { text?: string; timestamp?: number[] }) => {
    const [start, end] = c.timestamp ?? []
    const word = c.text?.trim()
    if (!word || !Number.isFinite(start) || !Number.isFinite(end)) return []
    return [{ word, startTime: start, endTime: end }]
  })
}

const manifest = JSON.parse(readFileSync(join(FIXTURES, 'corpus.json'), 'utf8')) as { songs: CorpusSong[] }
const baseline = JSON.parse(readFileSync(join(FIXTURES, 'corpus-baseline.json'), 'utf8')) as Record<
  string,
  Record<string, number | string>
>

// Documented measurement artifacts: cells allowed to exceed the baseline
// because the flagged line is verifiably at its ground-truth placement and the
// boundary metric misfires on ambiguous span attribution. Each entry needs a
// findings-doc reference; remove it when the baseline is next ratcheted.
//
// Cleared at the round-7 Task-16 ratchet (2026-07-15): the round-7 run-coverage
// gate (verse-on-instrumental fix) moved two honest `align_needs_review` cells —
// akfg-garbled-word 5→6 (the run no longer buys a false `approximate` on the
// 228s blip; row 15 stays needs_review) and stranger-than-heaven-word-medium
// 12→11 (rows 57-58 pulled from ~20s/16s late to within 0.7s/4.4s of LRC truth;
// row 57 upgraded needs_review→approximate at its true position). Both were
// audited against the LRC ground truth, folded into corpus-baseline.json via
// --write-baseline, and are guarded by garbledFixture.guard.test.ts +
// instrumentalFixture.guard.test.ts. See
// docs/superpowers/audits/2026-07-14-approx-run-diagnosis.md "Round 7".
const ALLOWED_MEASUREMENT_ARTIFACTS: Record<string, Record<string, number>> = {}

describe('audit corpus — alignment non-regression', () => {
  it('baseline has a row for every corpus song', () => {
    // Without this, a typo'd song name would silently skip that song's
    // assertions forever (the per-song guard below warns but passes).
    const missing = manifest.songs.filter((s) => !baseline[s.name]).map((s) => s.name)
    expect(missing, `re-snapshot with: npx tsx scripts/audit-corpus.mjs --write-baseline`).toEqual([])
  })

  for (const song of manifest.songs) {
    // 20s: the two-pass alignment re-run is CPU-bound and can exceed the 5s
    // default when the whole suite runs in parallel workers.
    it(`${song.name} does not regress vs baseline`, { timeout: 20_000 }, () => {
      const lineTexts = readFileSync(join(FIXTURES, song.lyrics), 'utf8')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
      let words = loadTranscriptWords(join(FIXTURES, song.transcript))
      const sheetRows: TimedLine[] = lineTexts.map((original) => ({
        original,
        translation: '',
        startTime: 0,
        endTime: 0,
      }))
      // Mirror audit-corpus.mjs: a row with an EN-forced transcript audits the
      // mixed two-pass path and scores against the merged transcript.
      let refined
      if (song.transcriptEn) {
        const enWords = loadTranscriptWords(join(FIXTURES, song.transcriptEn))
        const mixed = refineMixedLanguageAlignment(sheetRows, words, enWords)
        refined = mixed.refined
        words = mixed.transcriptWords
      } else {
        refined = refineAlignmentWithPhrases(sheetRows, words, song.lang)
      }

      const base = baseline[song.name]
      if (!base) {
        // New corpus songs have no row until the baseline is re-snapshotted
        // (audit-corpus.mjs --write-baseline). Warn so drift is visible; a
        // strict coverage assertion lands with the snapshot.
        console.warn(`corpus-scorecard: no baseline row for ${song.name} — skipping`)
        return
      }

      const quality = refined.lineAlignmentQuality ?? []
      const needsReview = quality.filter((q) => q === 'needs_review').length
      let monotonicity = 0
      let zeroDur = 0
      let longDur = 0
      let pileup = 0
      let compressed = 0
      for (let i = 0; i < refined.lines.length; i++) {
        const l = refined.lines[i]
        const dur = l.endTime - l.startTime
        const text = l.original || l.translation
        if (dur <= 0.1) zeroDur++
        if (dur > 18) longDur++
        if (i > 0 && l.startTime < refined.lines[i - 1].startTime) monotonicity++
        if (i > 0 && l.startTime - refined.lines[i - 1].startTime < 0.4) pileup++
        if (dur > 0 && dur < minLineDuration(text) * 0.55) compressed++
      }

      // Carve-outs cap alignment cells the same way as the boundary cells below.
      const cap = (key: string, baselineVal: number) =>
        Math.max(baselineVal, ALLOWED_MEASUREMENT_ARTIFACTS[song.name]?.[key] ?? 0)
      expect(refined.lines.length).toBe(lineTexts.length)
      expect(needsReview).toBeLessThanOrEqual(cap('align_needs_review', base.align_needs_review as number))
      expect(monotonicity).toBeLessThanOrEqual(cap('align_monotonicity', base.align_monotonicity as number))
      expect(zeroDur).toBeLessThanOrEqual(cap('align_zero_dur', base.align_zero_dur as number))
      expect(longDur).toBeLessThanOrEqual(cap('align_long_dur', base.align_long_dur as number))
      expect(pileup).toBeLessThanOrEqual(cap('align_pileup', base.align_pileup as number))
      expect(compressed).toBeLessThanOrEqual(cap('align_compressed', base.align_compressed as number))

      const sanitized = sanitizeTranscript(words)
      const spans = computeLineMatchedSpans(lineTexts, sanitized)
      const pass1 = alignLyrics(lineTexts, words, sheetRows, song.lang)
      const bnd1 = computeBoundaryMetrics(pass1.lines, spans, sanitized)
      const bnd2 = computeBoundaryMetrics(refined.lines, spans, sanitized)
      // Coverage-collapse guard: bnd_measured (how many lines were well-matched
      // enough to score) is emitted as a string in the baseline so checkBaseline
      // skips it — but a degenerate fallback that anchors nothing would drop it
      // from e.g. 31 to 1 while every boundary-defect count stays a pristine 0.
      // The defect ceilings alone can't catch that, so assert the measured count
      // does not fall below baseline (small tolerance for benign span drift).
      const baseMeasured = Number(base.bnd_measured)
      if (Number.isFinite(baseMeasured) && baseMeasured >= 5) {
        expect(
          bnd2.measured,
          `${song.name} boundary coverage collapsed: ${bnd2.measured} < ${baseMeasured}`,
        ).toBeGreaterThanOrEqual(baseMeasured - 2)
      }
      const boundaryChecks = [
        ['bnd_early_p1', bnd1.earlyEnd],
        ['bnd_early_p2', bnd2.earlyEnd],
        ['bnd_latestart_p1', bnd1.lateStart],
        ['bnd_latestart_p2', bnd2.lateStart],
        ['bnd_late_p1', bnd1.lateEnd],
        ['bnd_late_p2', bnd2.lateEnd],
        ['bnd_midword_p2', bnd2.midWord],
        ['bnd_beyond_audio', bnd2.beyondAudio],
      ] as const
      for (const [key, val] of boundaryChecks) {
        const baselineVal = base[key]
        if (typeof baselineVal === 'number') {
          const cap = Math.max(
            baselineVal,
            ALLOWED_MEASUREMENT_ARTIFACTS[song.name]?.[key] ?? 0,
          )
          expect(val, `${song.name} ${key} regressed: ${val} > ${cap}`).toBeLessThanOrEqual(cap)
        }
      }
    })
  }
})
