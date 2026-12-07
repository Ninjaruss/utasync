import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { LyricDisplay } from '../../src/lyrics/LyricDisplay'
import { useLyricsStore } from '../../src/lyrics/LyricsStore'

beforeEach(() => useLyricsStore.setState({
  lines: [{ original: 'Untimed words', translation: '', startTime: 0, endTime: 0 }],
  activeLine: -1, selectedLine: null, swipeHintDismissed: false, clozeMode: false,
}))
afterEach(() => act(() => useLyricsStore.setState({ selectedLine: null, swipeHintDismissed: false })))
describe('lyric guidance', () => {
  it('persists explicit dismissal and keeps the hint hidden after rehydration', async () => {
    const { unmount } = render(<LyricDisplay onLineClick={vi.fn()} onStepLine={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Hide swipe hint' }))
    expect(screen.queryByText(/Swipe left for next line/)).toBeNull()
    const saved = localStorage.getItem('utasync-lyrics')!
    expect(JSON.parse(saved).state.swipeHintDismissed).toBe(true)
    unmount()
    act(() => useLyricsStore.setState({ swipeHintDismissed: false }))
    // Restore exactly what the real dismissal saved, then simulate a reload.
    localStorage.setItem('utasync-lyrics', saved)
    await act(async () => { await useLyricsStore.persist.rehydrate() })
    render(<LyricDisplay onLineClick={vi.fn()} onStepLine={vi.fn()} />)
    expect(screen.queryByText(/Swipe left for next line/)).toBeNull()
  })
  it('explains manual selection on the row without stacking a banner and gesture hint', () => {
    useLyricsStore.setState({ selectedLine: 0 })
    render(<LyricDisplay onLineClick={vi.fn()} onStepLine={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Selected · no timing')
    expect(screen.queryByText(/Browsing untimed lyrics/)).toBeNull()
    expect(screen.queryByText(/Swipe left for next line/)).toBeNull()
  })
})
