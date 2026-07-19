/**
 * Truth-free "does this stage ever do anything?" probe. For every song in the
 * FULL corpus (corpus.json, 16 configs — not just the 4 with LRC truth) and
 * every ABLATABLE_STAGE, disable the stage and check whether any line start/end
 * moves. A stage that fires on 0 songs is dead weight everywhere (safe delete);
 * one that fires only on a narrow config is scoped (keep, but unmeasured for
 * accuracy — flag it). Complements ablation-matrix.mjs (which measures accuracy
 * on the truth subset).
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const FIXTURES = join(root, 'tests/ai-pipeline/fixtures')

function loadWords(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const arr = Array.isArray(raw)
    ? raw.map((w) => ({ word: (w.word ?? '').trim(), startTime: w.startTime, endTime: w.endTime }))
    : (raw.chunks ?? []).map((c) => ({ word: c.text?.trim(), startTime: c.timestamp?.[0], endTime: c.timestamp?.[1] }))
  return arr.filter((w) => w.word && Number.isFinite(w.startTime) && Number.isFinite(w.endTime))
}
const readLines = (p) => readFileSync(p, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
const diff = (a, b) =>
  a.length !== b.length ||
  a.some((l, i) => Math.abs(l.startTime - b[i].startTime) > 1e-6 || Math.abs(l.endTime - b[i].endTime) > 1e-6)

async function main() {
  const { refineAlignmentWithPhrases, ABLATABLE_STAGES } = await import(pathToFileURL(join(root, 'src/lyrics/phraseAlignment.ts')).href)
  const { refineMixedLanguageAlignment } = await import(pathToFileURL(join(root, 'src/ai-pipeline/mixedLanguageAlign.ts')).href)
  const manifest = JSON.parse(readFileSync(join(FIXTURES, 'corpus.json'), 'utf8'))

  const prepared = manifest.songs.map((song) => {
    const lineTexts = readLines(join(FIXTURES, song.lyrics))
    const sheetRows = lineTexts.map((original) => ({ original, translation: '', startTime: 0, endTime: 0 }))
    return {
      song, sheetRows,
      words: song.transcriptEn ? loadWords(join(FIXTURES, song.transcript)) : loadWords(join(FIXTURES, song.transcript)),
      en: song.transcriptEn ? loadWords(join(FIXTURES, song.transcriptEn)) : null,
    }
  })
  const run = (p, ablate) => {
    const refined = p.en
      ? refineMixedLanguageAlignment(p.sheetRows, p.words, p.en, { ablate }).refined
      : refineAlignmentWithPhrases(p.sheetRows, p.words, p.song.lang, undefined, { ablate })
    return refined.lines
  }

  const base = prepared.map((p) => run(p, undefined))
  const rows = []
  for (const stage of ABLATABLE_STAGES) {
    const fires = []
    for (let i = 0; i < prepared.length; i++) {
      const off = run(prepared[i], new Set([stage]))
      if (diff(base[i], off)) fires.push(prepared[i].song.name)
    }
    rows.push({ stage, count: fires.length, fires })
  }
  rows.sort((a, b) => a.count - b.count)

  console.log('=== Stage firing across the FULL 16-song corpus (truth-free) ===')
  console.log('count = # of 16 configs where disabling the stage changes ANY line time.\n')
  for (const r of rows) {
    const tag = r.count === 0 ? '  DEAD EVERYWHERE' : r.count <= 2 ? '  scoped' : ''
    console.log(`  ${String(r.count).padStart(2)}/16  ${r.stage.padEnd(20)}${tag}`)
    if (r.count > 0 && r.count <= 5) console.log(`         fires on: ${r.fires.join(', ')}`)
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
