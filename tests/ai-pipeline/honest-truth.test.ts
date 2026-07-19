import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { refineAlignmentWithPhrases } from '../../src/lyrics/phraseAlignment'
import { refineMixedLanguageAlignment } from '../../src/ai-pipeline/mixedLanguageAlign'
import type { TranscriptWord } from '../../src/ai-pipeline/aligner'
import { parseLrc, matchSheetToLrc } from '../../scripts/lib/lrcTruth.mjs'
import { computeTruthMetrics } from '../../scripts/lib/truthMetrics.mjs'

/**
 * SENIOR ACCURACY GATE. Scores the final aligner output against human-synced
 * LRC ground truth in ABSOLUTE seconds — the only metric that measures what the
 * listener hears. Replaces the old lrc-truth.test.ts, which subtracted a
 * per-song median offset (derived from the aligner's OWN char-LCS matcher) that
 * cancelled any whole-song constant lag and reported the residual as ~0 error.
 *
 * This gate asserts on RAW un-normalized error plus a within-0.5s COVERAGE
 * fraction (a median-based percentile cannot game coverage), and — crucially —
 * bounds the constant offset itself, so a systematic lag can no longer hide.
 *
 * Thresholds are the measured values plus small headroom; they only ratchet
 * DOWN as accuracy improves. A large `maxOffset` / low `minWithin05` is an
 * explicit KNOWN DEFECT locked so it cannot worsen — not a statement that the
 * alignment is good (see stranger-two-pass, the code-switching app path with a
 * ~1.18s merge lag flagged for a dedicated fix).
 *
 * LIMITATION: runs refine / mixed only — the shipped fresh-align path also runs
 * reanalyzeGaps afterward, which needs audio (not committed). Gap-pass accuracy
 * therefore has no ground-truth gate yet; see docs for the follow-up.
 *
 * Re-measure any time with: npx tsx scripts/audit-truth.mjs
 */
const here = dirname(fileURLToPath(import.meta.url))
const FIXTURES = join(here, 'fixtures')

interface TruthSong {
  name: string
  lang: 'ja' | 'en' | 'mixed'
  lyrics: string
  transcript: string
  transcriptEn?: string
  lrc: string
  diagnostic?: boolean
}

// Per-song gates: measured value + headroom. minWithin05 = floor on the fraction
// of lines within 0.5s of truth (higher is better). maxP90/maxOver1 = ceilings
// on raw absolute start error. maxOffset = ceiling on |median(start-truth)| — the
// constant lag the old test hid. Comments record the measured value (2026-07-18).
const THRESHOLDS: Record<string, { minWithin05: number; maxP90: number; maxOver1: number; maxOffset: number }> = {
  // Cleanly aligned ballad — the good case.
  'veil-word': { minWithin05: 0.74, maxP90: 1.1, maxOver1: 5, maxOffset: 0.4 }, // 0.771 / 0.97 / 4 / -0.08
  'guitar-loneliness-word': { minWithin05: 0.70, maxP90: 2.1, maxOver1: 10, maxOffset: 0.4 }, // 0.722 / 1.93 / 9 / 0.13
  'guitar-loneliness-segment': { minWithin05: 0.52, maxP90: 2.5, maxOver1: 12, maxOffset: 0.4 }, // 0.556 / 2.29 / 11 / 0.015
  // KNOWN DEFECT (Phase 2): the code-switching app path carries a ~1.18s merge
  // lag and low coverage. Locked so it cannot worsen; the goal is to RAISE
  // minWithin05 and LOWER maxOffset here, not to keep them.
  'stranger-two-pass': { minWithin05: 0.06, maxP90: 7.5, maxOver1: 42, maxOffset: 1.35 }, // 0.085 / 6.5 / 40 / 1.18
}

function loadWords(path: string): TranscriptWord[] {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const arr = Array.isArray(raw)
    ? raw.map((w: { word?: string; startTime?: number; endTime?: number }) => ({
        word: (w.word ?? '').trim(), startTime: w.startTime, endTime: w.endTime,
      }))
    : (raw.chunks ?? []).map((c: { text?: string; timestamp?: [number, number] }) => ({
        word: c.text?.trim(), startTime: c.timestamp?.[0], endTime: c.timestamp?.[1],
      }))
  return arr.filter((w: { word?: string; startTime?: number; endTime?: number }) =>
    w.word && Number.isFinite(w.startTime) && Number.isFinite(w.endTime)) as TranscriptWord[]
}
const readLines = (p: string) =>
  readFileSync(p, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)

const manifest = JSON.parse(readFileSync(join(FIXTURES, 'truth-corpus.json'), 'utf8')) as { songs: TruthSong[] }
const gated = manifest.songs.filter((s) => !s.diagnostic)

describe('honest ground-truth alignment (senior gate)', () => {
  it('every gated truth song has a threshold row', () => {
    const missing = gated.filter((s) => !THRESHOLDS[s.name]).map((s) => s.name)
    expect(missing, 'add a THRESHOLDS row (measure via scripts/audit-truth.mjs)').toEqual([])
  })

  for (const song of gated) {
    const t = THRESHOLDS[song.name]
    if (!t) continue
    it(`${song.name}: start error vs human LRC stays within measured bounds`, { timeout: 30_000 }, () => {
      const lineTexts = readLines(join(FIXTURES, song.lyrics))
      const lrc = JSON.parse(readFileSync(join(FIXTURES, song.lrc), 'utf8'))
      const truthTime = matchSheetToLrc(lineTexts, parseLrc(lrc.syncedLyrics))
      const sheetRows = lineTexts.map((original) => ({ original, translation: '', startTime: 0, endTime: 0 }))

      const refined = song.transcriptEn
        ? refineMixedLanguageAlignment(
            sheetRows,
            loadWords(join(FIXTURES, song.transcript)),
            loadWords(join(FIXTURES, song.transcriptEn)),
          ).refined
        : refineAlignmentWithPhrases(sheetRows, loadWords(join(FIXTURES, song.transcript)), song.lang)

      const m = computeTruthMetrics(refined.lines, truthTime)
      expect(m.all.raw.n, 'matched truth lines').toBeGreaterThanOrEqual(30)
      expect(m.all.raw.within05, `within-0.5s coverage floor`).toBeGreaterThanOrEqual(t.minWithin05)
      expect(m.all.raw.p90, `raw p90 start error`).toBeLessThanOrEqual(t.maxP90)
      expect(m.all.raw.over1, `lines >1s off`).toBeLessThanOrEqual(t.maxOver1)
      expect(Math.abs(m.offset), `constant lag |median(start-truth)|`).toBeLessThanOrEqual(t.maxOffset)
    })
  }
})
