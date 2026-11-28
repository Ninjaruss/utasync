// Reads back which lines the listener corrected and prints the tolerance curve, applying
// the analysis plan in README.md exactly as it was written before the data existed.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const PKG = 'net.ninjaruss.utasync'
const ADB = process.env.ADB ?? `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`
const CONTROL_VOID_RATE = 20 // percent; above this the run says nothing
const CORRECTED_MAJORITY = 50 // percent; the reported tolerance is the smallest size past this

const songId = process.argv[2]
if (!songId) { console.error('usage: node score.mjs <songId>'); process.exit(2) }

const key = JSON.parse(readFileSync(`.cache/tolerance/${songId}.json`, 'utf8'))
const corrected = new Set(
  execFileSync(ADB, ['shell', `run-as ${PKG} sqlite3 databases/utasync.db "select lineIndex from anchors where songId=${songId} and source='user';"`], { encoding: 'utf8' })
    .trim().split('\n').filter(Boolean).map(Number),
)

const pct = (hit, n) => (n === 0 ? 0 : (hit / n) * 100)
const bucket = (rows) => ({ n: rows.length, hit: rows.filter((k) => corrected.has(k.line)).length })

const controls = bucket(key.filter((k) => k.offset === 0))
const controlRate = pct(controls.hit, controls.n)

console.log(`song ${songId}: ${corrected.size} of ${key.length} lines corrected\n`)
console.log(`  controls (offset 0): ${controls.hit}/${controls.n} corrected = ${controlRate.toFixed(0)}%`)
if (controlRate >= CONTROL_VOID_RATE) {
  console.log(`\n  VOID: controls were corrected at ${controlRate.toFixed(0)}% (>=${CONTROL_VOID_RATE}%).`)
  console.log(`  The run measured tapping, not tolerance, and concludes nothing.`)
  process.exit(0)
}

const sizes = [...new Set(key.filter((k) => k.offset !== 0).map((k) => Math.abs(k.offset)))].sort((a, b) => a - b)
console.log(`\n  size    corrected        early            late`)
let tolerance = null
for (const s of sizes) {
  const all = bucket(key.filter((k) => Math.abs(k.offset) === s))
  const early = bucket(key.filter((k) => k.offset === -s))
  const late = bucket(key.filter((k) => k.offset === s))
  const rate = pct(all.hit, all.n)
  if (tolerance === null && rate >= CORRECTED_MAJORITY) tolerance = s
  console.log(`  ${s.toFixed(2)}s   ${String(all.hit).padStart(2)}/${String(all.n).padEnd(2)} ${rate.toFixed(0).padStart(3)}%` +
    `     ${String(early.hit).padStart(2)}/${String(early.n).padEnd(2)}` +
    `           ${String(late.hit).padStart(2)}/${String(late.n).padEnd(2)}`)
}

console.log(`\n  tolerance (smallest size at least half corrected): ${tolerance ? `${tolerance.toFixed(2)}s` : 'not reached'}`)
if (tolerance === null) console.log(`  -> nothing on the ladder annoyed them often enough; L70 cannot be settled from this run`)
else if (tolerance <= 1.0) console.log(`  -> L70 row 1 stands: approach B stays FAILED on the affordances that exist`)
else if (tolerance >= 2.0) console.log(`  -> L70 row 3 applies: an aligner's draft is worth revisiting`)
else console.log(`  -> between 1 s and 2 s: the gate does NOT settle it, and is reported as not settling it`)
