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
 * ⚠️ NOT an app-accuracy gate — a change-detector on node fixtures that do NOT
 * match the app. The isolate-vocals nudge is UNVERIFIED; here's why node can't
 * settle it.
 *
 * These transcripts are from scripts/*transcribe*.mjs (nodeWhisper), which
 * DIVERGES from the app even at the same model+dtype: the app runs Whisper at
 * wasm q8 (inferenceBackend.whisperBackend) and its committed veil transcript
 * aligns at 0.771 within-0.5s of LRC truth, but nodeWhisper's veil aligns at
 * 0.042 — a 0.73 gap on identical settings, likely from nodeWhisper's crude
 * nearest-neighbor resample. So the "separation helps 2×" measured here compared
 * two DEGRADED node transcripts; separation was partly compensating for that
 * degradation, which the real app doesn't have. (Chasing this at fp32 was a red
 * herring — the app uses q8, not fp16, for Whisper, by design.)
 *
 * Net: whether the nudge helps in the app is genuinely UNRESOLVED and can only be
 * measured in-browser (real app worker + Demucs + resampling). These assertions
 * are smoke-only. TODO: in-app measurement (drive the app, read the stored
 * alignment, score vs LRC truth).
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

// Change-detector on the q8 fixtures only. NOT proof the nudge helps the app —
// at fp32 (~app fp16) the sign flips (see docstring). If these numbers move,
// re-measure at fp32/in-app before drawing any accuracy conclusion.
describe('isolate-vocals: q8 separation measurement (documented confound, NOT app validation)', () => {
  it('[q8-only] records the stranger two-pass q8 separation delta', { timeout: 30_000 }, () => {
    const { sheet, truth } = truthFor('stranger-than-heaven/lyrics.txt', 'lrc-truth/stranger-than-heaven.json')
    const align = (ja: string, en: string) =>
      refineMixedLanguageAlignment(sheet(), loadWords(join(F, ja)), loadWords(join(F, en))).refined.lines
    const mixed = computeTruthMetrics(
      align('stranger-than-heaven/transcript.segment.mix-small.json', 'stranger-than-heaven/transcript.segment.forced-en.mix-small.json'), truth)
    const vocals = computeTruthMetrics(
      align('stranger-than-heaven/transcript.segment.vocals.json', 'stranger-than-heaven/transcript.segment.forced-en.vocals.json'), truth)

    // Both alignments must produce a full, valid timeline (smoke). The direction
    // of the q8 delta is recorded in the docstring, NOT asserted as app truth.
    expect(mixed.all.raw.n).toBeGreaterThanOrEqual(30)
    expect(vocals.all.raw.n).toBeGreaterThanOrEqual(30)
    expect(vocals.all.raw.within05).toBeGreaterThanOrEqual(0.1) // q8 artifact: 0.169; do NOT read as app benefit
  })

  it('[q8-only] records the veil single-pass q8 separation delta', { timeout: 30_000 }, () => {
    const { sheet, truth } = truthFor('veil/lyrics.ja.txt', 'lrc-truth/veil.json')
    const align = (ja: string) => refineAlignmentWithPhrases(sheet(), loadWords(join(F, ja)), 'ja').lines
    const mixed = computeTruthMetrics(align('veil/transcript.words.mix-small.json'), truth)
    const vocals = computeTruthMetrics(align('veil/transcript.words.vocals.json'), truth)
    expect(mixed.all.raw.n).toBeGreaterThanOrEqual(30)
    expect(vocals.all.raw.n).toBeGreaterThanOrEqual(30)
  })
})
