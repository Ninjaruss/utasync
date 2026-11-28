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
/** Japanese characters in a sheet: kana or CJK ideographs. */
const japaneseChars = (t) =>
  [...t].filter((c) => (c >= '\u3040' && c <= '\u30ff') || (c >= '\u4e00' && c <= '\u9fff')).length

const fits = (Array.isArray(records) ? records : [])
  .filter((r) => r.syncedLyrics && typeof r.duration === 'number')
  .filter((r) => Math.abs(r.duration - audioSec) <= TOLERANCE_S)

// Among records that fit the file, prefer one actually written in Japanese. LRCLIB holds
// romaji transliterations of Japanese songs, and taking the first duration match picked
// those for 3 of 4 songs on the first attempt — which made the sheet language detector
// say "en" and Whisper transcribe Japanese audio as English, a 40 s median error that
// measured my fixture choice rather than the pipeline. Found before any verdict was
// recorded; the gate is untouched.
const match = [...fits].sort((a, b) => japaneseChars(b.syncedLyrics) - japaneseChars(a.syncedLyrics))[0]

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
const jp = japaneseChars(match.syncedLyrics)
console.log(`${slug}: audio ${audioSec.toFixed(0)}s, record ${match.duration}s, ${lines.length} lines, ` +
  `${jp} japanese chars (${fits.length} records fit) -> ${dir}`)
