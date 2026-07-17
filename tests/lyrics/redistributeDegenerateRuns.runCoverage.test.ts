import { describe, it, expect } from 'vitest'
import { redistributeDegenerateRuns } from '../../src/lyrics/redistributeDegenerateRuns'
import type { TimedLine } from '../../src/core/types'

const line = (original: string, startTime: number, endTime: number): TimedLine => ({
  original,
  translation: '',
  startTime,
  endTime,
})
const w = (word: string, startTime: number, endTime: number) => ({ word, startTime, endTime })

function anchorWords(text: string, start: number, end: number) {
  const words = text.split(' ')
  const dur = (end - start) / words.length
  return words.map((word, i) => w(word, start + i * dur, start + (i + 1) * dur))
}

// Round-7 run-coverage lexical gate (user report: on "Rockn Roll Morning Light
// Falls On You" a whole verse was placed on an instrumental ~4:15–4:28).
// findActivityRegions treats ANY Whisper word as activity, so a hallucinated
// blip during an instrumental forms a false region that attracts the whole run.
// The gate rejects an activity region whose words lexically corroborate
// near-zero of the RUN's expected text, so the run spreads honestly instead.
describe('redistributeDegenerateRuns — run-coverage lexical gate', () => {
  const before = 'the quick brown fox jumps over the lazy dog again'
  const after = 'every good boy deserves fudge and cake at the party'
  const runLine = (i: number) => `moonlight velvet harbor drifting slowly ${i}`

  it('does NOT pack a run onto an instrumental-noise region that fails to match it', () => {
    // The only activity inside the [14,44] window is a lone ~1s hallucinated
    // blip (mirrors the AKFG `ような`): one word that shares no reliable run of
    // matched chars with the run's lyric lines (run-coverage ≈ 0) and carries
    // too little audio to be real vocals. The old packer clustered the whole
    // verse onto it and even upgraded lines to approximate; the gate rejects it
    // on both the lexical and the density clause.
    const words = [
      ...anchorWords(before, 10, 14),
      w('zzqx', 26, 27),
      ...anchorWords(after, 44, 48),
    ]
    const lines = [
      line(before, 10, 14),
      ...Array.from({ length: 3 }, (_, i) => line(runLine(i), 14 + i * 0.1, 14.1 + i * 0.1)),
      line(after, 44, 48),
    ]
    const res = redistributeDegenerateRuns(lines, words, 'ja')
    // Still re-timed (the run was degenerate) — but not onto the blip.
    expect(res.redistributed.slice(1, 4)).toEqual([true, true, true])
    // A rejected region leaves the fail-safe: spread across the whole window at
    // floor, off-activity — an honest needs_review, never a false approximate.
    expect(res.onActivity.slice(1, 4)).toEqual([false, false, false])
    // The first run line starts near the window start (~14), not jumping to the
    // 26s blip the old code clustered on.
    expect(res.lines[1].startTime).toBeLessThan(20)
    // The run occupies far more than the blip's 2s span — spread, not clustered.
    expect(res.lines[3].endTime - res.lines[1].startTime).toBeGreaterThan(6)
    // Anchors untouched.
    expect(res.lines[0]).toMatchObject({ startTime: 10, endTime: 14 })
    expect(res.lines[4]).toMatchObject({ startTime: 44, endTime: 48 })
  })

  it('still packs a run onto a real region whose words DO match it (gate is selective)', () => {
    // Same shape, but the mid-window [26,40] region is the run's own text —
    // real vocals Whisper caught (run-coverage well above threshold). The gate
    // keeps it and redistribution clusters the run there, exactly as before the
    // gate — the fix must not break healthy redistribution.
    const real = 'moonlight velvet harbor drifting slowly moonlight velvet harbor'
    const words = [
      ...anchorWords(before, 10, 14),
      ...anchorWords(real, 26, 40),
      ...anchorWords(after, 44, 48),
    ]
    const lines = [
      line(before, 10, 14),
      ...Array.from({ length: 4 }, (_, i) => line(runLine(i), 14 + i * 0.1, 14.1 + i * 0.1)),
      line(after, 44, 48),
    ]
    const res = redistributeDegenerateRuns(lines, words, 'ja')
    expect(res.redistributed.slice(1, 5)).toEqual([true, true, true, true])
    // The run is clustered onto the matched region starting ~26, NOT spread
    // from the window start (~14) the way a rejected region would force.
    expect(res.lines[1].startTime).toBeGreaterThanOrEqual(26 - 1e-6)
    expect(res.lines[4].endTime).toBeLessThanOrEqual(44)
    // Sitting on corroborated activity at meaningful width — eligible for the
    // approximate upgrade.
    expect(res.onActivity.slice(1, 5)).toEqual([true, true, true, true])
    expect(res.lines[0]).toMatchObject({ startTime: 10, endTime: 14 })
    expect(res.lines[5]).toMatchObject({ startTime: 44, endTime: 48 })
  })
})

// The density OR-clause: a region can fail the RUN-coverage gate yet be real
// vocals char-LCS cannot see — cross-script (katakana-over-EN, or JA lines vs
// the EN-forced mixed pass), or same-script garbled output in a song whose
// transcript is globally cross-language (the stranger-than-heaven regime, where
// most lines fail to anchor). It is kept when it carries real transcribed audio
// (>= DENSE_REGION_MIN_WORD_TIME_S = 1.5s of word/segment duration) AND, when
// run and region share a script, the song is globally unanchorable
// (anchored fraction < SAME_SCRIPT_DENSITY_MAX_ANCHORED_FRAC) — in a
// healthily-anchored song a same-script lexically-dead region is a hallucinated
// segment on an instrumental. A shorter lexically-dead region is the blip the
// gate exists to reject. These pin that branch directly (the corpus scorecard
// only exercises it transitively via stranger-than-heaven).
describe('redistributeDegenerateRuns — density OR-clause', () => {
  const before = 'the quick brown fox jumps over the lazy dog again'
  const after = 'every good boy deserves fudge and cake at the party'
  const runLine = (i: number) => `moonlight velvet harbor drifting slowly ${i}`
  // Katakana gibberish, the scenario the clause exists for: EN lyric heard by
  // JA-mode Whisper comes back cross-script, so char-LCS matches none of it
  // (run-coverage ≈ 0) and ONLY the density clause can keep it.
  const gibberish = 'ズグヴォ ペルカミ ミョハデ ギデュバ バヌケゾ'

  function scenario(regionStart: number, regionEnd: number) {
    const words = [
      ...anchorWords(before, 10, 14),
      ...anchorWords(gibberish, regionStart, regionEnd),
      ...anchorWords(after, 44, 48),
    ]
    const lines = [
      line(before, 10, 14),
      ...Array.from({ length: 3 }, (_, i) => line(runLine(i), 14 + i * 0.1, 14.1 + i * 0.1)),
      line(after, 44, 48),
    ]
    return { words, lines }
  }

  it('KEEPS a lexically-unmatched region that carries >= 1.5s of real audio', () => {
    // 14s of transcribed audio at [26,40]: char-LCS matches none of it, but the
    // sustained audio marks real vocals, so the run is packed onto it and the
    // lines sit on activity (eligible for the approximate upgrade). Guards the
    // density branch: with the OR-clause removed the region fails the lexical
    // gate and the run would spread from the window start with onActivity=false.
    const { words, lines } = scenario(26, 40)
    const res = redistributeDegenerateRuns(lines, words, 'ja')
    expect(res.redistributed.slice(1, 4)).toEqual([true, true, true])
    // Clustered onto the region (~26), not spread from the window start (~14).
    expect(res.lines[1].startTime).toBeGreaterThanOrEqual(26 - 1e-6)
    expect(res.lines[3].endTime).toBeLessThanOrEqual(44)
    expect(res.onActivity.slice(1, 4)).toEqual([true, true, true])
  })

  it('REJECTS the same gibberish when it spans < 1.5s (a blip, not vocals)', () => {
    // Identical lexically-dead words, but only 1.2s of audio at [26,27.2] — below
    // the density floor, so both clauses fail and the run spreads at floor.
    const { words, lines } = scenario(26, 27.2)
    const res = redistributeDegenerateRuns(lines, words, 'ja')
    expect(res.redistributed.slice(1, 4)).toEqual([true, true, true])
    // Not clustered on the 26s blip: spread from the window start, off-activity.
    expect(res.lines[1].startTime).toBeLessThan(20)
    expect(res.onActivity.slice(1, 4)).toEqual([false, false, false])
  })

  it('KEEPS a SAME-script lexically-dead region while the song is globally unanchorable', () => {
    // The stranger-than-heaven regime: a cross-language transcript (JA-mode
    // Whisper over EN vocals) comes back as garbled same-script Latin nothing
    // anchors on — here only 2 of 5 non-blank lines anchor (frac 0.4 < 0.6), so
    // char-LCS failing on this region proves nothing and the audio-time rescue
    // applies exactly as it did before the same-script regime gate.
    const latinGibberish = 'zzqx wkpb jjvg xxqq kkzz'
    const words = [
      ...anchorWords(before, 10, 14),
      ...anchorWords(latinGibberish, 26, 40),
      ...anchorWords(after, 44, 48),
    ]
    const lines = [
      line(before, 10, 14),
      ...Array.from({ length: 3 }, (_, i) => line(runLine(i), 14 + i * 0.1, 14.1 + i * 0.1)),
      line(after, 44, 48),
    ]
    const res = redistributeDegenerateRuns(lines, words, 'ja')
    expect(res.redistributed.slice(1, 4)).toEqual([true, true, true])
    // Clustered onto the region (~26), not spread from the window start (~14).
    expect(res.lines[1].startTime).toBeGreaterThanOrEqual(26 - 1e-6)
    expect(res.onActivity.slice(1, 4)).toEqual([true, true, true])
  })

  it('REJECTS a SAME-script dense region in a well-anchored song (Firefox AKFG report)', () => {
    // 2026-07-17 user report: on Firefox, segment-mode Whisper hallucinated a JA
    // segment over the instrumental break of a JA song, and a whole unanchored
    // verse was packed onto its left edge at ~2s floors, wearing `approx` chips.
    // Segment chunks are multi-second by construction, so the 1.5s density
    // floor (calibrated on ≤1.2s word-mode blips) is no barrier — and accidental
    // 2-char LCS matches make region-relative corroboration useless as a screen.
    // What convicts the region is the regime: most of THIS song anchored (6 of
    // 9 non-blank lines, frac 0.667 ≥ 0.6), so char-LCS demonstrably works here
    // and a lexically-dead dense region is noise.
    const jaAnchors = [
      '夜のむこうで灯りがゆれている',
      'ちいさな部屋にうたが降りつもる',
      'まぶしい朝をふたりで待っていた',
      'とおい汽笛が丘をわたっていく',
      'しずかな雨が窓をたたいている',
      'ひかりのすじが道をてらしていた',
    ]
    const jaRun = [
      '月かげの港をしずかに漂って',
      '銀いろの糸が空をつないだ',
      '遠いあかりが波にとけていく',
    ]
    const words = [
      ...jaAnchors.slice(0, 3).map((t, i) => w(t, 2 + i * 4, 5 + i * 4)),
      // The classic Whisper-JA instrumental hallucination: one long JA segment
      // (5s of "word time" — sails over the density floor).
      w('ご視聴ありがとうございました', 26, 31),
      ...jaAnchors.slice(3).map((t, i) => w(t, 44 + i * 4, 47 + i * 4)),
    ]
    const lines = [
      ...jaAnchors.slice(0, 3).map((t, i) => line(t, 2 + i * 4, 5 + i * 4)),
      ...jaRun.map((t, i) => line(t, 14 + i * 0.1, 14.1 + i * 0.1)),
      ...jaAnchors.slice(3).map((t, i) => line(t, 44 + i * 4, 47 + i * 4)),
    ]
    const res = redistributeDegenerateRuns(lines, words, 'ja')
    expect(res.redistributed.slice(3, 6)).toEqual([true, true, true])
    // Not packed onto the hallucinated segment at 26 — honest spread from the
    // window start, and never certified approximate on that noise.
    expect(res.lines[3].startTime).toBeLessThan(20)
    expect(res.onActivity.slice(3, 6)).toEqual([false, false, false])
  })
})
