import type { TimedLine } from '../core/types'
import { lineHasTiming, linePlaybackStart } from './lineTiming'

/** Select words in sheet order; without a cursor, navigate timed gaps by audio position. */
export function adjacentLyricLine(
  lines: TimedLine[], activeLine: number, selectedLine: number | null,
  position: number, delta: -1 | 1,
): number | null {
  const hasWords = (line: TimedLine) => !!(line.original.trim() || line.translation.trim())
  const cursor = selectedLine ?? activeLine
  if (cursor >= 0 && cursor < lines.length) {
    for (let i = cursor + delta; i >= 0 && i < lines.length; i += delta) {
      if (hasWords(lines[i])) return i
    }
    return null
  }
  const timed = lines.map((line, i) => ({ line, i })).filter(({ line }) => hasWords(line) && lineHasTiming(line))
  if (timed.length === 0) {
    const first = lines.findIndex(hasWords)
    return delta > 0 && first >= 0 ? first : null
  }
  if (delta > 0) return timed.find(({ line }) => linePlaybackStart(line) > position)?.i ?? null
  return timed.reverse().find(({ line }) => linePlaybackStart(line) <= position)?.i ?? null
}
