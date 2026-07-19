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
 * Ground-truth gate for the isolate-vocals nudge. The nudge re-runs alignment on
 * Demucs-separated vocals when a mixed-audio alignment is weak. This asserts the
 * vocal-separated transcript aligns MEASURABLY BETTER against human LRC truth
 * than the mixed-audio one, so the nudge is proven, not assumed.
 *
 * SAME-MODEL comparison: both the `.mix-small` (mixed audio) and `.vocals`
 * (Demucs-separated) fixtures are node whisper-small (scripts/transcribe-file.mjs
 * + scripts/separate-and-transcribe.mjs), so this measures SEPARATION, not model
 * quality. Comparing separated-small against the committed corpus transcripts
 * (a better model) falsely read "vocals worse" on veil — a −52pt confound that
 * inverts to +21pt BETTER once the model is held constant. Measured 2026-07-18:
 *   stranger (busy):  mix 0.085 -> vocals 0.169 within-0.5s, p90 6.70 -> 3.40s
 *   veil (clean):     mix 0.042 -> vocals 0.250 within-0.5s, p90 28.7 -> 16.0s
 * Separation helps on BOTH a busy mix and a clean ballad. Re-measure with
 * scripts/audit-vocal-separation.mjs.
 */
const here = dirname(fileURLToPath(import.meta.url))
const F = join(here, 'fixtures')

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

function truthFor(lyrics: string, lrc: string) {
  const lineTexts = readLines(join(F, lyrics))
  const parsed = JSON.parse(readFileSync(join(F, lrc), 'utf8'))
  const truth = matchSheetToLrc(lineTexts, parseLrc(parsed.syncedLyrics))
  const sheet = () => lineTexts.map((original) => ({ original, translation: '', startTime: 0, endTime: 0 }))
  return { sheet, truth }
}

describe('isolate-vocals nudge vs human LRC truth (same-model)', () => {
  it('separation improves the stranger-than-heaven busy mix (two-pass)', { timeout: 30_000 }, () => {
    const { sheet, truth } = truthFor('stranger-than-heaven/lyrics.txt', 'lrc-truth/stranger-than-heaven.json')
    const align = (ja: string, en: string) =>
      refineMixedLanguageAlignment(sheet(), loadWords(join(F, ja)), loadWords(join(F, en))).refined.lines
    const mixed = computeTruthMetrics(
      align('stranger-than-heaven/transcript.segment.mix-small.json', 'stranger-than-heaven/transcript.segment.forced-en.mix-small.json'), truth)
    const vocals = computeTruthMetrics(
      align('stranger-than-heaven/transcript.segment.vocals.json', 'stranger-than-heaven/transcript.segment.forced-en.vocals.json'), truth)

    expect(vocals.all.raw.within05, 'vocals within-0.5s').toBeGreaterThanOrEqual(0.15) // measured 0.169
    expect(vocals.all.raw.within05, 'vocals must beat mixed on coverage').toBeGreaterThan(mixed.all.raw.within05)
    expect(vocals.all.raw.p90, 'vocals must beat mixed on p90').toBeLessThan(mixed.all.raw.p90)
  })

  it('separation improves the veil clean ballad too (single-pass) — not just busy mixes', { timeout: 30_000 }, () => {
    const { sheet, truth } = truthFor('veil/lyrics.ja.txt', 'lrc-truth/veil.json')
    const align = (ja: string) => refineAlignmentWithPhrases(sheet(), loadWords(join(F, ja)), 'ja').lines
    const mixed = computeTruthMetrics(align('veil/transcript.words.mix-small.json'), truth)
    const vocals = computeTruthMetrics(align('veil/transcript.words.vocals.json'), truth)

    // Same-model, separation still wins — proving the earlier "vocals worse on
    // veil" was a model confound, not separation harming clean audio.
    expect(vocals.all.raw.within05, 'veil vocals must beat mixed on coverage').toBeGreaterThan(mixed.all.raw.within05)
  })
})
