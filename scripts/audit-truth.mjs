/**
 * Honest ground-truth alignment audit. For every song in truth-corpus.json,
 * runs the REAL refine path over a committed transcript and scores the final
 * line starts against a committed human-synced LRC fixture in ABSOLUTE seconds
 * (see scripts/lib/truthMetrics.mjs — no offset cancellation, plus a within-0.5s
 * coverage fraction the old lrc-truth.test.ts couldn't express).
 *
 * This is the senior accuracy instrument and the ablation measurement tool:
 * unlike the transcript-relative corpus scorecard, its "truth" is the singer,
 * not the aligner's own matcher.
 *
 *   npx tsx scripts/audit-truth.mjs               # table
 *   npx tsx scripts/audit-truth.mjs --json        # machine-readable (ablation)
 *   npx tsx scripts/audit-truth.mjs --per-line    # per-line signed error (pick quarantine sets)
 *   npx tsx scripts/audit-truth.mjs --ablate=STAGE # disable one refine stage (see phraseAlignment ABLATABLE)
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const FIXTURES = join(root, 'tests/ai-pipeline/fixtures')

const JSON_OUT = process.argv.includes('--json')
const PER_LINE = process.argv.includes('--per-line')
const ablateArg = process.argv.find((a) => a.startsWith('--ablate='))
const ABLATE = ablateArg ? ablateArg.slice('--ablate='.length).split(',').filter(Boolean) : []

function loadWords(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const arr = Array.isArray(raw)
    ? raw.map((w) => ({ word: (w.word ?? '').trim(), startTime: w.startTime, endTime: w.endTime }))
    : (raw.chunks ?? []).map((c) => ({ word: c.text?.trim(), startTime: c.timestamp?.[0], endTime: c.timestamp?.[1] }))
  return arr.filter((w) => w.word && Number.isFinite(w.startTime) && Number.isFinite(w.endTime))
}
const readLines = (p) => readFileSync(p, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)

async function main() {
  const { refineAlignmentWithPhrases } = await import(pathToFileURL(join(root, 'src/lyrics/phraseAlignment.ts')).href)
  const { refineMixedLanguageAlignment } = await import(pathToFileURL(join(root, 'src/ai-pipeline/mixedLanguageAlign.ts')).href)
  const { parseLrc, matchSheetToLrc } = await import(pathToFileURL(join(root, 'scripts/lib/lrcTruth.mjs')).href)
  const { computeTruthMetrics } = await import(pathToFileURL(join(root, 'scripts/lib/truthMetrics.mjs')).href)

  const ablate = ABLATE.length ? new Set(ABLATE) : undefined
  const manifest = JSON.parse(readFileSync(join(FIXTURES, 'truth-corpus.json'), 'utf8'))
  const rows = {}
  const perLine = {}

  for (const song of manifest.songs) {
    const lineTexts = readLines(join(FIXTURES, song.lyrics))
    const lrc = JSON.parse(readFileSync(join(FIXTURES, song.lrc), 'utf8'))
    const truthTime = matchSheetToLrc(lineTexts, parseLrc(lrc.syncedLyrics))
    const sheetRows = lineTexts.map((original) => ({ original, translation: '', startTime: 0, endTime: 0 }))

    let refined
    if (song.transcriptEn) {
      const ja = loadWords(join(FIXTURES, song.transcript))
      const en = loadWords(join(FIXTURES, song.transcriptEn))
      const mixed = refineMixedLanguageAlignment(sheetRows, ja, en, { ablate })
      refined = mixed.refined
    } else {
      const words = loadWords(join(FIXTURES, song.transcript))
      refined = refineAlignmentWithPhrases(sheetRows, words, song.lang, undefined, { ablate })
    }

    const m = computeTruthMetrics(refined.lines, truthTime, { quarantine: song.quarantine ?? [] })
    rows[song.name] = { ...m, matched: m.all.raw.n, mode: refined.mode }

    if (PER_LINE) {
      perLine[song.name] = []
      for (let i = 0; i < refined.lines.length; i++) {
        if (truthTime[i] == null) continue
        perLine[song.name].push({
          i,
          err: Number((refined.lines[i].startTime - truthTime[i]).toFixed(2)),
          out: Number(refined.lines[i].startTime.toFixed(2)),
          truth: Number(truthTime[i].toFixed(2)),
          text: lineTexts[i].slice(0, 28),
        })
      }
    }
  }

  if (JSON_OUT) {
    console.log(JSON.stringify({ ablate: ABLATE, rows }, null, 2))
    return
  }
  if (PER_LINE) {
    for (const [name, lines] of Object.entries(perLine)) {
      console.log(`\n### ${name} — per-line signed error (output - truth)`)
      for (const l of lines) {
        const flag = Math.abs(l.err) > 3 ? ' ***' : Math.abs(l.err) > 1 ? ' *' : ''
        console.log(`  [${String(l.i).padStart(2)}] err=${String(l.err).padStart(7)}s  out=${String(l.out).padStart(6)} truth=${String(l.truth).padStart(6)}  ${l.text}${flag}`)
      }
    }
    return
  }

  console.log(`=== Honest ground-truth alignment audit${ABLATE.length ? ` (ablated: ${ABLATE.join(',')})` : ''} ===`)
  console.log(`Scoring line starts vs human LRC in absolute seconds. Lower error / higher within-0.5s is better.\n`)
  const hdr = ['song', 'n', 'offset', 'raw.p50', 'raw.p90', 'raw>1s', 'w/in.5s', 'norm.p50', 'norm.p90', 'anch>1s', 'anch.w.5s']
  const w = [26, 4, 7, 8, 8, 6, 8, 9, 9, 8, 9]
  const fmt = (vals) => vals.map((v, i) => String(v).padStart(w[i])).join(' ')
  console.log(fmt(hdr))
  console.log('-'.repeat(w.reduce((a, b) => a + b + 1, 0)))
  for (const [name, r] of Object.entries(rows)) {
    console.log(fmt([
      name, r.all.raw.n, r.offset,
      r.all.raw.p50, r.all.raw.p90, r.all.raw.over1, r.all.raw.within05,
      r.anchorable.norm.p50, r.anchorable.norm.p90, r.anchorable.raw.over1, r.anchorable.raw.within05,
    ]))
  }
  console.log('\nColumns: raw.* = |start-truth| absolute (no offset). offset = median(start-truth) = the constant lag (a defect if large).')
  console.log('norm.* = error after removing that one constant shift (shape). anch.* = the same on non-quarantined lines only.')
}

main().catch((e) => { console.error(e); process.exit(1) })
