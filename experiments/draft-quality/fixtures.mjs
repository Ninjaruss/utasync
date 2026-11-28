// Rebuilds the lyrics and LRC truth for a song from its version-matching LRCLIB record,
// into .cache/draft-quality/<slug>/ — never the repository, because both are song text
// (rule 6). Prints counts and durations only.
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const UA = 'utasync-draft-quality/1.0'
const TOLERANCE_S = 3

const [, , slug, mp3, title, artist] = process.argv
if (!slug || !mp3 || !title) {
  console.error('usage: node fixtures.mjs <slug> <mp3> <title> [artist]')
  process.exit(2)
}

const audioSec = Number.parseFloat(execFileSync('ffprobe', [
  '-v', 'error', '-show_entries', 'format=duration',
  '-of', 'default=noprint_wrappers=1:nokey=1', mp3,
], { encoding: 'utf8' }).trim())

const params = artist ? { track_name: title, artist_name: artist } : { track_name: title }
const res = await fetch(`https://lrclib.net/api/search?${new URLSearchParams(params)}`, { headers: { 'User-Agent': UA } })
const records = res.ok ? await res.json() : []
const match = (Array.isArray(records) ? records : [])
  .filter((r) => r.syncedLyrics && typeof r.duration === 'number')
  .find((r) => Math.abs(r.duration - audioSec) <= TOLERANCE_S)

if (!match) {
  console.error(`${slug}: no record within ${TOLERANCE_S}s of ${audioSec.toFixed(0)}s`)
  process.exit(1)
}

const lines = match.syncedLyrics.split('\n')
  .map((l) => /^\[\d+:\d+(?:\.\d+)?\]\s*(.*)$/.exec(l.trim())?.[1]?.trim())
  .filter((t) => t)

const dir = `.cache/draft-quality/${slug}`
mkdirSync(dir, { recursive: true })
writeFileSync(`${dir}/lyrics.txt`, lines.join('\n'))
writeFileSync(`${dir}/truth.json`, JSON.stringify({ syncedLyrics: match.syncedLyrics }))
console.log(`${slug}: audio ${audioSec.toFixed(0)}s, record ${match.duration}s, ${lines.length} lines -> ${dir}`)
