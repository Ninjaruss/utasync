/**
 * Label precision/recall vs human LRC truth — the false-positive/negative
 * instrument. Uses the committed APP-MADE transcripts (reliable; not nodeWhisper)
 * + truth-corpus.json. For each 'good'-labeled line, is it actually near truth?
 *
 * Reports two things, both on OFFSET-CORRECTED error (the song's own uniform lag
 * removed — a whole-song lag is a timing defect, not a labeling one; the labeler
 * can only be blamed for lines off RELATIVE to the rest of the song):
 *   FALSE POSITIVE: labeled 'good' but > tol from truth (a confidently-wrong highlight)
 *   FALSE NEGATIVE: within tol of truth but NOT 'good' (honest line over-flagged)
 *
 *   npx tsx scripts/audit-labels.mjs [--tol 1.0] [--list]
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const F = join(root, 'tests/ai-pipeline/fixtures')
const arg = (flag, d) => { const i = process.argv.indexOf(flag); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const TOL = Number(arg('--tol', '1.0'))
const LIST = process.argv.includes('--list')

function loadWords(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const a = Array.isArray(raw)
    ? raw.map((w) => ({ word: (w.word ?? '').trim(), startTime: w.startTime, endTime: w.endTime }))
    : (raw.chunks ?? []).map((c) => ({ word: c.text?.trim(), startTime: c.timestamp?.[0], endTime: c.timestamp?.[1] }))
  return a.filter((w) => w.word && Number.isFinite(w.startTime) && Number.isFinite(w.endTime))
}
const rl = (p) => readFileSync(p, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0 }

async function main() {
  const { refineAlignmentWithPhrases } = await import(pathToFileURL(join(root, 'src/lyrics/phraseAlignment.ts')).href)
  const { refineMixedLanguageAlignment } = await import(pathToFileURL(join(root, 'src/ai-pipeline/mixedLanguageAlign.ts')).href)
  const { computeLineMatchedSpans } = await import(pathToFileURL(join(root, 'src/ai-pipeline/contentAligner.ts')).href)
  const { sanitizeTranscript } = await import(pathToFileURL(join(root, 'src/ai-pipeline/aligner.ts')).href)
  const { parseLrc, matchSheetToLrc } = await import(pathToFileURL(join(root, 'scripts/lib/lrcTruth.mjs')).href)
  const manifest = JSON.parse(readFileSync(join(F, 'truth-corpus.json'), 'utf8'))

  let totGood = 0, totFP = 0, totOn = 0, totFN = 0
  for (const song of manifest.songs) {
    if (song.diagnostic) continue
    const lineTexts = rl(join(F, song.lyrics))
    const lrc = JSON.parse(readFileSync(join(F, song.lrc), 'utf8'))
    const truth = matchSheetToLrc(lineTexts, parseLrc(lrc.syncedLyrics))
    const sheet = lineTexts.map((original) => ({ original, translation: '', startTime: 0, endTime: 0 }))
    let refined, words
    if (song.transcriptEn) {
      const ja = loadWords(join(F, song.transcript)); const en = loadWords(join(F, song.transcriptEn))
      const m = refineMixedLanguageAlignment(sheet, ja, en); refined = m.refined; words = m.transcriptWords
    } else {
      words = loadWords(join(F, song.transcript)); refined = refineAlignmentWithPhrases(sheet, words, song.lang)
    }
    const q = refined.lineAlignmentQuality ?? []
    // offset = median(start - truth) over well-matched lines (remove the uniform lag)
    const spans = computeLineMatchedSpans(lineTexts, sanitizeTranscript(words))
    const diffs = []
    for (let i = 0; i < refined.lines.length; i++) {
      const s = spans[i]
      if (truth[i] == null || !s || s.matchedChars / Math.max(1, s.totalChars) < 0.5) continue
      diffs.push(refined.lines[i].startTime - truth[i])
    }
    const offset = median(diffs)

    const fp = [], fn = []
    let good = 0, on = 0
    for (let i = 0; i < refined.lines.length; i++) {
      if (truth[i] == null) continue
      const err = Math.abs(refined.lines[i].startTime - (truth[i] + offset))
      const cov = spans[i] ? spans[i].matchedChars / Math.max(1, spans[i].totalChars) : 0
      // off-evidence: how far the line's START sits from where its own matched
      // chars first appear in the transcript (span.firstTime). A 'good' line far
      // from its own evidence is a mis-anchor a gate could catch.
      const offEvidence = spans[i] && spans[i].firstTime != null ? Math.abs(refined.lines[i].startTime - spans[i].firstTime) : null
      if (q[i] === 'good') { good++; if (err > TOL) fp.push({ i, err, cov, offEvidence }) }
      if (err <= TOL) { on++; if (q[i] !== 'good') fn.push({ i, err, q: q[i] }) }
    }
    totGood += good; totFP += fp.length; totOn += on; totFN += fn.length
    const prec = good ? (100 * (good - fp.length) / good).toFixed(0) : '—'
    console.log(`\n${song.name} (offset ${offset.toFixed(2)}s removed):`)
    console.log(`  'good' precision ${prec}%  (${fp.length}/${good} 'good' lines > ${TOL}s off = FALSE POSITIVES)`)
    console.log(`  over-flag ${fn.length}/${on} on-time lines not 'good' = FALSE NEGATIVES`)
    if (LIST && fp.length) for (const f of fp) console.log(`    FP #${f.i} err=${f.err.toFixed(2)}s cov=${f.cov.toFixed(2)} offEvid=${f.offEvidence == null ? '—' : f.offEvidence.toFixed(2) + 's'}  ${lineTexts[f.i].slice(0, 30)}`)
  }
  console.log(`\n=== TOTAL: 'good' precision ${(100 * (totGood - totFP) / Math.max(1, totGood)).toFixed(0)}% (${totFP}/${totGood} FP) | over-flag ${totFN}/${totOn} FN | tol=${TOL}s ===`)
}
main().catch((e) => { console.error(e); process.exit(1) })
