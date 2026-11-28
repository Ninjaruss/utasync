// Writes a known offset onto each line of a prepared song, as an "auto" anchor, so the
// owner can play it once and tap the lines that bother them. See README.md for the
// method and the analysis plan, both written before any trial existed.
//
// Prints line INDICES and times only, never lyric text (rule 6). The key is saved under
// .cache/tolerance/ and is not committed — and is not shown to the listener.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const PKG = 'net.ninjaruss.utasync'
const ADB = process.env.ADB ?? `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`
const LADDER = [0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0]
/** A third of the lines are controls: without them this measures enthusiasm, not tolerance. */
const CONTROL_SHARE = 1 / 3
/** A moved line must still sit this far inside its neighbours, or applyAnchors clamps it
 *  and the key becomes a lie. */
const MARGIN_S = 0.3

const sql = (q) => execFileSync(ADB, ['shell', `run-as ${PKG} sqlite3 databases/utasync.db "${q}"`], { encoding: 'utf8' }).trim()

const songId = process.argv[2]
if (!songId) {
  console.error('usage: node perturb.mjs <songId>')
  process.exit(2)
}

const rows = sql(`select lineIndex, startMs from lines where songId=${songId} and startMs is not null order by lineIndex;`)
  .split('\n').filter(Boolean)
  .map((l) => { const [i, ms] = l.split('|'); return { line: Number(i), t: Number(ms) / 1000 } })

if (rows.length < 10) {
  console.error(`song ${songId} has ${rows.length} timed lines; need at least 10`)
  process.exit(1)
}

/** Largest ladder value that keeps the line strictly between its neighbours. */
function room(i) {
  const prev = i > 0 ? rows[i - 1].t : 0
  const next = i < rows.length - 1 ? rows[i + 1].t : rows[i].t + 10
  return { back: Math.max(0, rows[i].t - prev - MARGIN_S), fwd: Math.max(0, next - rows[i].t - MARGIN_S) }
}

// Assign sizes round-robin so every rung is used, then shuffle which line gets which.
const order = rows.map((_, i) => i)
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1))
  ;[order[i], order[j]] = [order[j], order[i]]
}
const controls = Math.round(rows.length * CONTROL_SHARE)
const key = []
let rung = 0
let clamped = 0
order.forEach((idx, n) => {
  if (n < controls) { key.push({ ...rows[idx], offset: 0, clamped: false }); return }
  const wanted = LADDER[rung++ % LADDER.length]
  const sign = Math.random() < 0.5 ? -1 : 1
  const { back, fwd } = room(idx)
  const limit = sign < 0 ? back : fwd
  // The rung we wanted if it fits, else the largest that does, else nothing — in which
  // case the line becomes a control. Taking the largest that fits REGARDLESS of what was
  // wanted collapses the ladder onto its top rungs, which is what the first dry run did.
  const fitted = LADDER.filter((v) => v <= Math.min(wanted, limit)).pop() ?? 0
  if (fitted !== wanted) clamped++
  key.push({ ...rows[idx], offset: sign * fitted, clamped: fitted !== wanted })
})
key.sort((a, b) => a.line - b.line)

const writes = key
  .map((k) => `insert or replace into anchors (songId,lineIndex,timeMs,source,writtenAtMs) values (${songId},${k.line},${Math.round((k.t + k.offset) * 1000)},'auto',0);`)
  .join('')
execFileSync(ADB, ['shell', `run-as ${PKG} sqlite3 databases/utasync.db "${writes}"`])

mkdirSync('.cache/tolerance', { recursive: true })
writeFileSync(`.cache/tolerance/${songId}.json`, JSON.stringify(key, null, 2))

const used = key.filter((k) => k.offset !== 0)
const sizes = [...new Set(used.map((k) => Math.abs(k.offset)))].sort((a, b) => a - b)
console.log(`song ${songId}: ${key.length} timed lines`)
console.log(`  ${key.length - used.length} controls (offset 0), ${used.length} moved`)
console.log(`  sizes in play: ${sizes.join(', ')} s   (${clamped} line(s) limited by their neighbours)`)
console.log(`  key saved to .cache/tolerance/${songId}.json — do not open it before listening`)
console.log(`\n  Now: open the song, turn on Fix timing, play it once, tap the lines that bother you.`)
console.log(`  Then: node experiments/tolerance/score.mjs ${songId}`)
