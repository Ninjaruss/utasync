import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LyricDisplay } from '../../src/lyrics/LyricDisplay'
import { useLyricsStore } from '../../src/lyrics/LyricsStore'

beforeEach(() => {
  useLyricsStore.setState({
    activeLine: -1, furiganaMode: 'none', clozeMode: false,
    lines: [
      { original: 'First', translation: '', startTime: 2, endTime: 4 },
      { original: 'Chorus', translation: '', startTime: 4, endTime: 6 },
      { original: 'Chorus', translation: '', startTime: 8, endTime: 10 },
    ],
  })
})

describe('current lyric cue at line entry', () => {
  it('follows entry, repeated lyrics, backward seeks, and gaps with exactly one current row', () => {
    const { container } = render(<LyricDisplay onLineClick={vi.fn()} />)
    const current = () => [...container.querySelectorAll('[aria-current="true"]')]
      .map((el) => el.getAttribute('data-line-index'))
    expect(current()).toEqual([])
    for (const [position, expected] of [[2, '0'], [4, '1'], [8, '2'], [2, '0']] as const) {
      act(() => useLyricsStore.getState().syncPosition(position))
      expect(current()).toEqual([expected])
    }
    act(() => useLyricsStore.getState().syncPosition(7))
    expect(current()).toEqual([])
    act(() => useLyricsStore.getState().syncPosition(10))
    expect(current()).toEqual([])
  })

  it('does not mark untimed lyrics as current', () => {
    useLyricsStore.getState().setLines([{ original: 'Untimed', translation: '', startTime: 0, endTime: 0 }])
    const { container } = render(<LyricDisplay onLineClick={vi.fn()} />)
    act(() => useLyricsStore.getState().syncPosition(0))
    expect(container.querySelector('[aria-current="true"]')).toBeNull()
  })
})
