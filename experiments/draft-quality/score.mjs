// Applies the gate in README.md to the logs scripts/e2e-align.mjs produced.
//
// e2e-align prints per-line error with the median whole-song offset REMOVED (the
// residual frame) and prints the offset itself. The gate decides on the ABSOLUTE frame,
// per that script's own documentation: a constant lag is what the listener hears, and
// Android has no global-offset control, so every line would have to be tapped out. Both
// frames are reconstructed here: absolute = residual + offset.
//
// Reads logs that contain lyric text and prints line indices and times only (rule 6).
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const NEEDS_FIX_S = 1.0 // what counts as a line the user would tap
const MAX_SHARE = 10 // percent of lines, gate clause 1
const DISASTER_SHARE = 25 // percent, gate clause 2

const dir = process.argv[2]
if (!dir) { console.error('usage: node score.mjs <log-dir>'); process.exit(2) }

const rows = []
for (const file of readdirSync(dir).filter((f) => f.endsWith('.log')).sort()) {
  const text = readFileSync(join(dir, file), 'utf8')
  const offset = Number(/offset (-?\d+\.\d+)s removed/.exec(text)?.[1] ?? NaN)
  const residual = [...text.matchAll(/^.{0,3}#\s*\d+\s+(-?\d+\.\d+)s /gm)].map((m) => Number(m[1]))
  const took = /duration=(\d+\.\d+)s/.exec(text)?.[1]
  if (!Number.isFinite(offset) || residual.length === 0) {
    rows.push({ song: file.replace(/\.log$/, ''), failed: true })
    continue
  }
  const absolute = residual.map((e) => Math.abs(e + offset))
  const res = residual.map(Math.abs)
  const share = (xs) => (xs.filter((e) => e > NEEDS_FIX_S).length / xs.length) * 100
  const p = (xs, q) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]
  rows.push({
    song: file.replace(/\.log$/, ''),
    n: absolute.length,
    offset,
    audio: took,
    absFix: absolute.filter((e) => e > NEEDS_FIX_S).length,
    absShare: share(absolute),
    absP50: p(absolute, 0.5),
    absP90: p(absolute, 0.9),
    resShare: share(res),
    resP50: p(res, 0.5),
  })
}

console.log(`a line "needs a tap" when it is more than ${NEEDS_FIX_S.toFixed(1)}s from truth\n`)
console.log(`  song          lines  offset | ABSOLUTE: taps  share   p50    p90 | residual: share   p50`)
for (const r of rows) {
  if (r.failed) { console.log(`  ${r.song.padEnd(13)}  — run failed or produced no table`); continue }
  console.log(
    `  ${r.song.padEnd(13)} ${String(r.n).padStart(4)}  ${r.offset.toFixed(2).padStart(6)}s |` +
    `${String(r.absFix).padStart(14)} ${r.absShare.toFixed(0).padStart(4)}% ${r.absP50.toFixed(2).padStart(6)}s ${r.absP90.toFixed(2).padStart(6)}s |` +
    `${r.resShare.toFixed(0).padStart(16)}% ${r.resP50.toFixed(2).padStart(6)}s`,
  )
}

const ok = rows.filter((r) => !r.failed)
const passing = ok.filter((r) => r.absShare <= MAX_SHARE).length
const disaster = ok.filter((r) => r.absShare > DISASTER_SHARE)
console.log(`\n  gate 1: <=${MAX_SHARE}% of lines need a tap -> ${passing}/${ok.length} songs` +
  `   (the 5th song could not be rebuilt, so this must hold on all ${ok.length}: stricter, not looser)`)
console.log(`  gate 2: no song over ${DISASTER_SHARE}% -> ${disaster.length === 0 ? 'ok' : `VIOLATED by ${disaster.length}`}`)
const pass = ok.length > 0 && passing === ok.length && disaster.length === 0
console.log(`\n  VERDICT: ${pass ? 'the draft route is worth shipping' : 'the draft route does NOT turn this into a few taps'}`)
