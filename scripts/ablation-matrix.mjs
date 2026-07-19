/**
 * Per-stage ablation matrix. Disables each refine tuner stage (ABLATABLE_STAGES)
 * one at a time and measures the change in ground-truth accuracy across the
 * shipped truth-corpus configs, so we can tell which heuristics earn their keep
 * and which are deletable dead weight ("too many pieces").
 *
 *   npx tsx scripts/ablation-matrix.mjs            # ranked table
 *   npx tsx scripts/ablation-matrix.mjs --json
 *
 * Reading it: Δwithin05 is (stage-OFF − baseline) summed over shipped configs.
 *   negative  → removing the stage HURTS coverage → load-bearing, keep.
 *   ~zero     → stage does nothing measurable → freeloader, deletion candidate.
 *   positive  → removing the stage HELPS → actively harmful, strong delete/fix.
 * Δover1 is (baseline − OFF) summed (higher = stage prevented >1s errors).
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const FIXTURES = join(root, 'tests/ai-pipeline/fixtures')
const JSON_OUT = process.argv.includes('--json')

function loadWords(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const arr = Array.isArray(raw)
    ? raw.map((w) => ({ word: (w.word ?? '').trim(), startTime: w.startTime, endTime: w.endTime }))
    : (raw.chunks ?? []).map((c) => ({ word: c.text?.trim(), startTime: c.timestamp?.[0], endTime: c.timestamp?.[1] }))
  return arr.filter((w) => w.word && Number.isFinite(w.startTime) && Number.isFinite(w.endTime))
}
const readLines = (p) => readFileSync(p, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)

async function main() {
  const { refineAlignmentWithPhrases, ABLATABLE_STAGES } = await import(pathToFileURL(join(root, 'src/lyrics/phraseAlignment.ts')).href)
  const { refineMixedLanguageAlignment } = await import(pathToFileURL(join(root, 'src/ai-pipeline/mixedLanguageAlign.ts')).href)
  const { parseLrc, matchSheetToLrc } = await import(pathToFileURL(join(root, 'scripts/lib/lrcTruth.mjs')).href)
  const { computeTruthMetrics } = await import(pathToFileURL(join(root, 'scripts/lib/truthMetrics.mjs')).href)

  const manifest = JSON.parse(readFileSync(join(FIXTURES, 'truth-corpus.json'), 'utf8'))
  // Only score shipped paths; the ja-only diagnostic is excluded from verdicts.
  const songs = manifest.songs.filter((s) => !s.diagnostic)

  // Preload each song's inputs + truth once.
  const prepared = songs.map((song) => {
    const lineTexts = readLines(join(FIXTURES, song.lyrics))
    const lrc = JSON.parse(readFileSync(join(FIXTURES, song.lrc), 'utf8'))
    const truthTime = matchSheetToLrc(lineTexts, parseLrc(lrc.syncedLyrics))
    const sheetRows = lineTexts.map((original) => ({ original, translation: '', startTime: 0, endTime: 0 }))
    return {
      song, sheetRows, truthTime,
      words: song.transcriptEn ? null : loadWords(join(FIXTURES, song.transcript)),
      ja: song.transcriptEn ? loadWords(join(FIXTURES, song.transcript)) : null,
      en: song.transcriptEn ? loadWords(join(FIXTURES, song.transcriptEn)) : null,
    }
  })

  const run = (p, ablate) => {
    const refined = p.song.transcriptEn
      ? refineMixedLanguageAlignment(p.sheetRows, p.ja, p.en, { ablate }).refined
      : refineAlignmentWithPhrases(p.sheetRows, p.words, p.song.lang, undefined, { ablate })
    return computeTruthMetrics(refined.lines, p.truthTime)
  }

  const base = prepared.map((p) => run(p, undefined))
  const results = []
  for (const stage of ABLATABLE_STAGES) {
    const off = prepared.map((p) => run(p, new Set([stage])))
    let dWithin = 0, dOver1 = 0, dP90 = 0, dOffset = 0, changedAny = false
    const perSong = []
    for (let i = 0; i < prepared.length; i++) {
      const b = base[i].all.raw, o = off[i].all.raw
      const dw = o.within05 - b.within05           // <0 = stage helps coverage
      const do1 = b.over1 - o.over1                 // >0 = stage prevents >1s errors
      const changed = dw !== 0 || do1 !== 0 || Math.abs(off[i].offset - base[i].offset) > 0.001 || o.p90 !== b.p90
      if (changed) changedAny = true
      dWithin += dw; dOver1 += do1; dP90 += (b.p90 - o.p90); dOffset += Math.abs(off[i].offset - base[i].offset)
      perSong.push({ song: prepared[i].song.name, dWithin: Number(dw.toFixed(3)), dOver1: do1 })
    }
    let verdict
    if (dWithin > 0.005) verdict = 'HARMFUL (removing helps)'
    else if (dWithin < -0.005 || dOver1 > 0) verdict = 'load-bearing'
    else if (!changedAny) verdict = 'NO-OP (never fires here)'
    else verdict = 'neutral (deletion candidate)'
    results.push({ stage, dWithin: Number(dWithin.toFixed(3)), dOver1, dP90: Number(dP90.toFixed(2)), dOffset: Number(dOffset.toFixed(3)), verdict, perSong })
  }

  // Rank: load-bearing (most negative dWithin) first, then neutral, then no-op, then harmful last-but-flagged.
  results.sort((a, b) => a.dWithin - b.dWithin)

  if (JSON_OUT) { console.log(JSON.stringify({ base, results }, null, 2)); return }

  console.log('=== Refine tuner ablation matrix (shipped truth configs: ' + songs.map((s) => s.name).join(', ') + ') ===')
  console.log('Δwithin05<0 = stage HELPS coverage (keep). ~0 = does nothing (delete candidate). >0 = HARMFUL.\n')
  const w = [22, 10, 8, 8, 8, 34]
  const hdr = ['stage', 'Δwithin05', 'Δover1', 'ΔP90', 'ΔoffAbs', 'verdict']
  const fmt = (v) => v.map((x, i) => String(x).padStart(w[i])).join(' ')
  console.log(fmt(hdr)); console.log('-'.repeat(w.reduce((a, b) => a + b + 1, 0)))
  for (const r of results) console.log(fmt([r.stage, r.dWithin, r.dOver1, r.dP90, r.dOffset, r.verdict]))
  console.log('\nInterpretation: NO-OP + neutral stages are deletion candidates; HARMFUL stages should be removed or fixed;')
  console.log('load-bearing stages stay. NOTE: only', songs.length, 'shipped songs — widen truth-corpus.json to harden these verdicts.')
}

main().catch((e) => { console.error(e); process.exit(1) })
