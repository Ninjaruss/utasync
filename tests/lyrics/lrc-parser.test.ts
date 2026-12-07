import { describe, it, expect } from 'vitest'
import { parseLRC, parseLRCPair, hasLrcTimestamps } from '../../src/lyrics/lrc-parser'

const jaLRC = `[00:12.50]星に願いを
[00:15.20]夢の中で待ってる
[00:18.90]朝が来るまで`

const enLRC = `[00:12.50]Wish upon a star
[00:15.20]Waiting in my dreams
[00:18.90]Until morning comes`

describe('parseLRC', () => {
  it('parses timestamps correctly', () => {
    const lines = parseLRC(jaLRC)
    expect(lines[0].startTime).toBeCloseTo(12.5)
    expect(lines[1].startTime).toBeCloseTo(15.2)
  })

  it('parses text content', () => {
    const lines = parseLRC(jaLRC)
    expect(lines[0].original).toBe('星に願いを')
  })

  it('sets endTime to next line startTime', () => {
    const lines = parseLRC(jaLRC)
    expect(lines[0].endTime).toBeCloseTo(15.2)
  })

  it('sets last line endTime to startTime + 5', () => {
    const lines = parseLRC(jaLRC)
    expect(lines[2].endTime).toBeCloseTo(23.9)
  })

  it('skips metadata lines', () => {
    const lrc = `[ti:Test Song]\n[ar:Artist]\n[00:01.00]Line one`
    const lines = parseLRC(lrc)
    expect(lines).toHaveLength(1)
    expect(lines[0].original).toBe('Line one')
  })

  it('applies a negative [offset:] as a delay in milliseconds', () => {
    // Intentional contract correction: this regression formerly expected 9.5,
    // encoding the PWA's reversed sign. Android and FFmpeg subtract the offset:
    // https://ffmpeg.org/doxygen/trunk/lrcdec_8c_source.html#l00216
    // Existing stored timings are not reparsed; this changes new imports only.
    const lrc = `[offset:-500]\n[00:10.00]Line one`
    const lines = parseLRC(lrc)
    expect(lines[0].startTime).toBeCloseTo(10.5)
  })

  it('applies a positive [offset:] earlier, including metadata after lyrics', () => {
    for (const lrc of ['[offset:500]\n[00:10.00]Synthetic line', '[00:10.00]Synthetic line\n[offset:500]']) {
      expect(parseLRC(lrc)[0].startTime).toBeCloseTo(9.5)
    }
  })

  it('clamps timestamps shifted before zero without changing no-offset input', () => {
    expect(parseLRC('[offset:2000]\n[00:01.00]Synthetic line')[0].startTime).toBe(0)
    expect(parseLRC('[00:01.00]Synthetic line')[0].startTime).toBe(1)
  })

  it('expands repeated time tags and sorts all occurrences across physical rows', () => {
    const lines = parseLRC('[01:30.00][00:12.00]Synthetic chorus\n[00:20.00]Synthetic middle')
    expect(lines.map(({ startTime, endTime, original }) => ({ startTime, endTime, original }))).toEqual([
      { startTime: 12, endTime: 20, original: 'Synthetic chorus' },
      { startTime: 20, endTime: 90, original: 'Synthetic middle' },
      { startTime: 90, endTime: 95, original: 'Synthetic chorus' },
    ])
  })

  it('accepts spaced repeated tags with every supported fractional shape', () => {
    expect(parseLRC('[0:01.5] [0:03:05] [0:04.005] Synthetic words').map((l) => l.startTime))
      .toEqual([1.5, 3.05, 4.005])
  })

  it('applies a global offset to every repeat occurrence', () => {
    expect(parseLRC('[00:12.00][01:30.00]Synthetic chorus\n[offset:-500]').map((l) => l.startTime))
      .toEqual([12.5, 90.5])
  })

  it('preserves empty timed markers so repeated lyrics can end before an instrumental', () => {
    const lines = parseLRC('[00:01.00][00:11.00]Synthetic words\n[00:05.00][00:15.00]')
    expect(lines.map((l) => [l.startTime, l.endTime, l.original])).toEqual([
      [1, 5, 'Synthetic words'], [5, 11, ''], [11, 15, 'Synthetic words'], [15, 20, ''],
    ])
  })

  it('leaves time-like brackets inside words untouched', () => {
    const lines = parseLRC('[00:12.00]Synthetic [01:30.00] text')
    expect(lines).toHaveLength(1)
    expect(lines[0].original).toBe('Synthetic [01:30.00] text')
  })

  it('parses single-digit minutes and a missing fraction', () => {
    // Shapes the cleanup path already strips, so the parser must read them too.
    expect(parseLRC('[0:05.50]a\n[0:10]b').map((l) => l.startTime)).toEqual([5.5, 10])
  })

  it('scales the fraction by its digit count', () => {
    expect(parseLRC('[00:01.5]a')[0].startTime).toBeCloseTo(1.5)   // tenths
    expect(parseLRC('[00:01.05]a')[0].startTime).toBeCloseTo(1.05) // hundredths
    expect(parseLRC('[00:01.005]a')[0].startTime).toBeCloseTo(1.005) // milliseconds
  })

  it('returns empty array for empty input', () => {
    expect(parseLRC('')).toEqual([])
  })
})

describe('parseLRCPair', () => {
  it('merges two LRC files into bilingual lines', () => {
    const lines = parseLRCPair(jaLRC, enLRC)
    expect(lines[0].original).toBe('星に願いを')
    expect(lines[0].translation).toBe('Wish upon a star')
    expect(lines[0].startTime).toBeCloseTo(12.5)
  })

  it('handles mismatched line counts gracefully', () => {
    const shortEn = `[00:12.50]Wish upon a star`
    const lines = parseLRCPair(jaLRC, shortEn)
    expect(lines).toHaveLength(3)
    expect(lines[1].translation).toBe('')
  })
})

describe('hasLrcTimestamps', () => {
  it('recognizes multiple leading time tags on a single physical row', () => {
    expect(hasLrcTimestamps('[00:12.00][01:30.00]Synthetic chorus')).toBe(true)
    expect(hasLrcTimestamps('[0:12] [1:30] Synthetic chorus')).toBe(true)
  })

  it('is true when at least two lines carry a time tag', () => {
    expect(hasLrcTimestamps('[00:03.72]a\n[00:06.76]b')).toBe(true)
  })

  it('is true for a full LRC with fractional-ms tags', () => {
    expect(hasLrcTimestamps('[00:03.720]a\n[00:06.760]b\n[00:10.08]c')).toBe(true)
  })

  // These shapes are stripped as LRC tags by lyricCleanup's LEADING_LRC_TAGS_RE,
  // so detection has to accept them too. When it did not, the paste was stripped
  // *and* judged untimed, and the user's timings were silently discarded.
  it('accepts the same tag shapes the cleanup path strips', () => {
    expect(hasLrcTimestamps('[0:05.00]a\n[0:10.00]b')).toBe(true)
    expect(hasLrcTimestamps('[0:05]a\n[0:10]b')).toBe(true)
    expect(hasLrcTimestamps('[00:05]a\n[00:10]b')).toBe(true)
    expect(hasLrcTimestamps('[0:05:00]a\n[0:10:00]b')).toBe(true)
    expect(hasLrcTimestamps('[123:45.678]a\n[124:00.000]b')).toBe(true)
  })

  it('is false for plain lyrics', () => {
    expect(hasLrcTimestamps('first line\nsecond line\nthird line')).toBe(false)
  })

  it('is false when only a single stray tag is present', () => {
    expect(hasLrcTimestamps('meet me at [00:12.00]\nplain lyric line')).toBe(false)
    expect(hasLrcTimestamps('[00:12.00]Synthetic [01:30.00] text')).toBe(false)
  })

  it('is false for empty text', () => {
    expect(hasLrcTimestamps('')).toBe(false)
  })
})
