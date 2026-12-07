import type { TimedLine } from '../core/types'

/**
 * The numeric shape here must stay in step with `LEADING_LRC_TAGS_RE` in
 * lyricCleanup.ts, which decides what counts as a strippable LRC tag. When the
 * two disagreed, a paste like `[0:05.00]` (single-digit minutes) or `[0:05]`
 * (no fraction) was stripped as a tag by the cleanup path but NOT detected as
 * LRC here — so `linesFromPaste` fell back to plain text and the user's timings
 * were silently thrown away.
 */
const TIMESTAMP_RE = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/
const METADATA_RE = /^\[(?:ti|ar|al|by|re|ve):/i
const OFFSET_RE = /^\[offset:\s*([+-]?\d+)\]/i

function parseTimestampRow(line: string): { times: number[]; text: string } | null {
  const times: number[] = []
  let text = line
  // Each leading tag represents an occurrence of the same words, often a
  // repeated chorus. Stop at the words so timestamps within the lyric stay text.
  for (let match = text.match(TIMESTAMP_RE); match; match = text.match(TIMESTAMP_RE)) {
    const minutes = parseInt(match[1])
    const seconds = parseInt(match[2])
    // Fraction digit count sets the scale (1 = tenths, 3 = milliseconds).
    const frac = match[3]
    const fraction = frac ? parseInt(frac) / 10 ** frac.length : 0
    times.push(minutes * 60 + seconds + fraction)
    text = text.slice(match[0].length).trimStart()
  }
  return times.length > 0 ? { times, text: text.trim() } : null
}

export function parseLRC(lrc: string): TimedLine[] {
  const lines: Array<{ startTime: number; text: string }> = []
  let offsetSec = 0

  for (const raw of lrc.split('\n')) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const offsetMatch = trimmed.match(OFFSET_RE)
    if (offsetMatch) {
      offsetSec = parseInt(offsetMatch[1], 10) / 1000
      continue
    }
    if (METADATA_RE.test(trimmed)) continue
    const parsed = parseTimestampRow(trimmed)
    if (parsed) {
      for (const startTime of parsed.times) lines.push({ startTime, text: parsed.text })
    }
  }

  // LRC offsets are global even when metadata follows the lyrics. Positive
  // means earlier, matching Android and FFmpeg's lrcdec.c (pts = ts - offset).
  // This intentionally corrects the PWA's former sign on NEW imports only;
  // previously stored timings have already been resolved and are untouched.
  for (const line of lines) line.startTime = Math.max(0, line.startTime - offsetSec)
  lines.sort((a, b) => a.startTime - b.startTime)

  return lines.map((line, i): TimedLine => ({
    startTime: line.startTime,
    endTime: lines[i + 1]?.startTime ?? line.startTime + 5,
    original: line.text,
    translation: '',
  }))
}

/**
 * True when the text looks like a timed LRC: at least two leading time tags,
 * including multiple tags on one row. Shares the row parser with parseLRC so
 * repeat notation cannot be detected differently from how it is imported.
 * The >=2 threshold still rejects a single stray bracketed timecode.
 */
export function hasLrcTimestamps(text: string): boolean {
  let count = 0
  for (const raw of text.split('\n')) {
    count += parseTimestampRow(raw.trim())?.times.length ?? 0
    if (count >= 2) return true
  }
  return false
}

export function parseLRCPair(originalLRC: string, translationLRC: string): TimedLine[] {
  const origLines = parseLRC(originalLRC)
  const transLines = parseLRC(translationLRC)

  return origLines.map((line, i): TimedLine => ({
    ...line,
    translation: transLines[i]?.original ?? '',
  }))
}
