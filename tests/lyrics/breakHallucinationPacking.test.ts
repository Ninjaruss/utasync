import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { refineAlignmentWithPhrases } from '../../src/lyrics/phraseAlignment'
import type { TimedLine } from '../../src/core/types'

// End-to-end regression pin for the 2026-07-17 Firefox report: a segment-mode
// transcript whose verse evidence around the instrumental break is missing,
// with a fat hallucinated JA segment on the break itself (segment-mode Whisper
// routinely emits multi-second segments over instrumentals). Before the
// density-regime gate (pipeline v23), redistributeDegenerateRuns packed the
// whole unanchored verse onto the hallucination's left edge at ~2s floors and
// the onActivity upgrade certified the lines `approximate` — the user saw
// lyrics glued to dead air at 3:57–4:14 wearing trustworthy chips.
const here = dirname(fileURLToPath(import.meta.url))
const FIXTURES = join(here, '..', 'ai-pipeline', 'fixtures')

describe('firefox AKFG simulation', () => {
  it('does not pack the verse onto a hallucinated break segment', () => {
    const lineTexts = readFileSync(join(FIXTURES, 'akfg/lyrics.ja.txt'), 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    const raw = JSON.parse(readFileSync(join(FIXTURES, 'akfg/transcript.segment.json'), 'utf8'))
    const words = (raw.chunks as { text?: string; timestamp?: number[] }[]).flatMap((c) => {
      const [start, end] = c.timestamp ?? []
      const word = c.text?.trim()
      if (!word || !Number.isFinite(start) || !Number.isFinite(end)) return []
      return [{ word, startTime: start!, endTime: end! }]
    })
    // Knock out the transcript between 214s and 299s (the verse before the
    // break, the break itself, and the verse after it up to the 初めから anchor)
    // and insert a hallucinated segment mid-break — the Firefox-run shape.
    const holed = words.filter((w) => w.endTime <= 214 || w.startTime >= 299)
    holed.push({ word: 'ご視聴ありがとうございました', startTime: 237, endTime: 244 })
    holed.sort((a, b) => a.startTime - b.startTime)

    const sheetRows: TimedLine[] = lineTexts.map((original) => ({
      original,
      translation: '',
      startTime: 0,
      endTime: 0,
    }))
    const refined = refineAlignmentWithPhrases(sheetRows, holed, 'ja')
    const quality = refined.lineAlignmentQuality ?? []

    // The instrumental break (~228–262 in the good transcript). No line may sit
    // fully inside it wearing a trusted label — that is the reported failure
    // (verse lines at 3:57–4:14 with `approx` chips on dead air).
    const packedTrusted = refined.lines
      .map((l, i) => ({ l, i, q: quality[i] }))
      .filter(({ l, q }) =>
        l.startTime >= 230 && l.endTime <= 258 &&
        (q === 'approximate' || q === 'good'))
    expect(
      packedTrusted.map(({ i, l, q }) => `${i}@${l.startTime.toFixed(1)}-${l.endTime.toFixed(1)}:${q}`),
    ).toEqual([])
  })
})
