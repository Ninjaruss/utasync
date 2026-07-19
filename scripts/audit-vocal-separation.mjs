/**
 * Does the isolate-vocals nudge actually improve alignment? Aligns the SAME
 * song two ways — from the mixed-audio transcript and from the vocal-separated
 * transcript (scripts/separate-and-transcribe.mjs) — and scores both against LRC
 * ground truth (scripts/lib/truthMetrics.mjs). This is the first honest gate for
 * vocal separation, which otherwise has zero ground-truth coverage.
 *
 *   npx tsx scripts/audit-vocal-separation.mjs
 *
 * Songs whose vocals fixtures don't exist yet are skipped with a note; generate
 * them with:
 *   npx tsx scripts/separate-and-transcribe.mjs public/e2e/stranger.mp3 \
 *     --language japanese --mode segment --out .../transcript.segment.vocals.json
 *   npx tsx scripts/separate-and-transcribe.mjs public/e2e/stranger.mp3 \
 *     --language english  --mode segment --out .../transcript.segment.forced-en.vocals.json
 */
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const F = join(root, 'tests/ai-pipeline/fixtures')

// Each entry pairs a mixed-audio alignment with its vocal-separated twin.
// `en`/`enVocals` present => the two-pass (mixed-language app) path.
//
// ⚠️ This does NOT reliably measure the app. nodeWhisper diverges from the app
// even at the same model+dtype (app runs Whisper at wasm q8; its committed veil
// transcript aligns 0.771 vs nodeWhisper's 0.042 — likely nodeWhisper's crude
// resample). So a mix-vs-vocals delta here compares two DEGRADED node transcripts,
// and separation partly just compensates for that degradation. Whether the nudge
// helps the real app is UNRESOLVED — measure in-browser (real worker + Demucs +
// resampling). Keep the mix/vocals models identical here regardless.
const SONGS = [
  {
    name: 'stranger (two-pass, busy mix)',
    lang: 'mixed',
    lyrics: 'stranger-than-heaven/lyrics.txt',
    lrc: 'lrc-truth/stranger-than-heaven.json',
    ja: 'stranger-than-heaven/transcript.segment.mix-small.json',
    en: 'stranger-than-heaven/transcript.segment.forced-en.mix-small.json',
    jaVocals: 'stranger-than-heaven/transcript.segment.vocals.json',
    enVocals: 'stranger-than-heaven/transcript.segment.forced-en.vocals.json',
  },
  {
    name: 'veil (ja, clean ballad)',
    lang: 'ja',
    lyrics: 'veil/lyrics.ja.txt',
    lrc: 'lrc-truth/veil.json',
    ja: 'veil/transcript.words.mix-small.json',
    jaVocals: 'veil/transcript.words.vocals.json',
  },
]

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

  console.log('=== Vocal separation vs mixed audio — start error vs human LRC ===')
  console.log('MIXED = current app transcript; VOCALS = isolate-vocals nudge. Higher within-0.5s / lower offset is better.\n')

  for (const s of SONGS) {
    const need = [s.jaVocals, s.enVocals].filter(Boolean)
    const missing = need.filter((p) => !existsSync(join(F, p)))
    if (missing.length) {
      console.log(`• ${s.name}: SKIP — missing ${missing.join(', ')} (run separate-and-transcribe.mjs)`)
      continue
    }
    const lineTexts = readLines(join(F, s.lyrics))
    const lrc = JSON.parse(readFileSync(join(F, s.lrc), 'utf8'))
    const truth = matchSheetToLrc(lineTexts, parseLrc(lrc.syncedLyrics))
    const sheet = () => lineTexts.map((original) => ({ original, translation: '', startTime: 0, endTime: 0 }))

    const align = (jaPath, enPath) => {
      if (enPath) {
        return refineMixedLanguageAlignment(sheet(), loadWords(join(F, jaPath)), loadWords(join(F, enPath))).refined
      }
      return refineAlignmentWithPhrases(sheet(), loadWords(join(F, jaPath)), s.lang)
    }
    const mixed = computeTruthMetrics(align(s.ja, s.en).lines, truth)
    const vocals = computeTruthMetrics(align(s.jaVocals, s.enVocals).lines, truth)

    const row = (label, m) =>
      `  ${label.padEnd(7)} within-0.5s=${m.all.raw.within05.toFixed(3)}  p90=${m.all.raw.p90.toFixed(2)}s  >1s=${m.all.raw.over1}  offset=${m.offset.toFixed(2)}s`
    const dW = vocals.all.raw.within05 - mixed.all.raw.within05
    const verdict = dW > 0.02 ? 'VOCALS BETTER ✓' : dW < -0.02 ? 'VOCALS WORSE ✗' : 'no clear difference'
    console.log(`• ${s.name}  (${mixed.all.raw.n} truth lines)`)
    console.log(row('MIXED', mixed))
    console.log(row('VOCALS', vocals))
    console.log(`  Δ within-0.5s = ${(dW * 100).toFixed(1)} pts  →  ${verdict}\n`)
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
