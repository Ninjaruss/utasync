import { describe, expect, it } from 'vitest'
import { adjacentLyricLine } from '../../src/lyrics/lineNavigation'
import type { TimedLine } from '../../src/core/types'
const lines: TimedLine[] = [
  { original: 'First', translation: '', startTime: 2, endTime: 4 },
  { original: 'Untimed', translation: '', startTime: 0, endTime: 0 },
  { original: '', translation: '', startTime: 5, endTime: 8 },
  { original: 'Last', translation: '', startTime: 8, endTime: 10 },
]
describe('adjacent lyric selection', () => {
  it('uses sheet order from the sounding line or manual cursor, skipping blank markers', () => {
    expect(adjacentLyricLine(lines, 0, null, 3, 1)).toBe(1)
    expect(adjacentLyricLine(lines, 0, 1, 3, 1)).toBe(3)
    expect(adjacentLyricLine(lines, 3, null, 9, -1)).toBe(1)
  })
  it('finds timed neighbors during a mid-song gap', () => {
    expect(adjacentLyricLine(lines, -1, null, 6, 1)).toBe(3)
    expect(adjacentLyricLine(lines, -1, null, 6, -1)).toBe(0)
  })
  it('respects intro and outro boundaries', () => {
    expect(adjacentLyricLine(lines, -1, null, 0, 1)).toBe(0)
    expect(adjacentLyricLine(lines, -1, null, 0, -1)).toBeNull()
    expect(adjacentLyricLine(lines, -1, null, 12, 1)).toBeNull()
    expect(adjacentLyricLine(lines, -1, null, 12, -1)).toBe(3)
    expect(adjacentLyricLine(lines, 3, null, 9, 1)).toBeNull()
  })
  it('starts manual browsing when no lines have timing', () => {
    const untimed = lines.map(l => ({ ...l, startTime: 0, endTime: 0 }))
    expect(adjacentLyricLine(untimed, -1, null, 6, 1)).toBe(0)
    expect(adjacentLyricLine(untimed, -1, 0, 6, 1)).toBe(1)
    expect(adjacentLyricLine(untimed, -1, null, 6, -1)).toBeNull()
    expect(adjacentLyricLine([], -1, null, 0, 1)).toBeNull()
  })
})
