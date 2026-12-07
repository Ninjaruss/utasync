import { describe, it, expect, vi, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { db } from '../../src/core/db/schema'
import { PlayerView } from '../../src/player/PlayerView'
import { linePlaybackStart } from '../../src/lyrics/lineTiming'
import type { TimedLine } from '../../src/core/types'
import { usePlayerStore } from '../../src/player/PlayerStore'
import { useLyricsStore } from '../../src/lyrics/LyricsStore'

const play = vi.fn()
const pause = vi.fn()
const seek = vi.fn()

// A stored upload song's audio must actually load for playback to be enabled.
vi.mock('../../src/core/opfs/audio', () => ({
  getAudioFile: vi.fn(async () => new File([], 'song1.mp3')),
}))

vi.mock('../../src/player/AudioEngine', () => ({
  AudioEngine: class {
    duration = 10; position = 3
    play = play
    pause = pause
    seek = seek
    async load() {} destroy() {} setRate() {} setVolume() {}
    onTimeUpdate() {} onEnd() {}
  },
}))

beforeEach(async () => {
  usePlayerStore.setState({ currentSongId: null, playbackState: 'idle', position: 0, duration: 0 })
  useLyricsStore.setState({ lines: [], activeLine: -1 })
  play.mockClear()
  pause.mockClear()
  seek.mockClear()
  await db.songs.clear()
  await db.songs.put({
    id: 'song1', title: 'T', artist: 'A',
    audioStoredPath: 'songs/song1.mp3',
    sources: [{ provider: 'upload', ref: 'song1', hasAudio: true }],
    lyrics: { lines: [{ startTime: 1, endTime: 3, original: 'hello', translation: '' }], sourceLanguage: 'en', translationLanguage: 'en', alignmentMode: 'manual' },
    syncState: 'synced', createdAt: new Date(),
  } as never)
})

describe('PlayerView keyboard shortcuts', () => {
  it('uses lyric swipes to seek without changing paused or playing state', async () => {
    await db.songs.update('song1', { 'lyrics.lines': [
      { startTime: 1, endTime: 3, original: 'First', translation: '' },
      { startTime: 3, endTime: 6, original: 'Second', translation: '' },
      { startTime: 6, endTime: 9, original: 'Last', translation: '' },
    ] })
    render(<PlayerView songId="song1" onBack={vi.fn()} />)
    await screen.findByText('First')
    fireEvent.click(screen.getByText('First'))
    await waitFor(() => expect(seek).toHaveBeenCalled())
    play.mockClear()
    pause.mockClear()
    const region = screen.getByRole('region', { name: 'Lyrics' })
    const swipe = (from: number, to: number) => {
      fireEvent.touchStart(region, { touches: [{ identifier: 1, clientX: from, clientY: 120 }] })
      fireEvent.touchEnd(region, { touches: [], changedTouches: [{ identifier: 1, clientX: to, clientY: 120 }] })
    }
    for (const playbackState of ['paused', 'playing'] as const) {
      act(() => {
        usePlayerStore.setState({ playbackState })
        useLyricsStore.setState({ activeLine: 0 })
      })
      swipe(220, 100)
      expect(seek).toHaveBeenLastCalledWith(2.82)
      expect(useLyricsStore.getState().activeLine).toBe(1)
      expect(usePlayerStore.getState().playbackState).toBe(playbackState)
      swipe(100, 220)
      expect(seek.mock.calls.at(-1)?.[0]).toBeCloseTo(0.82)
      expect(useLyricsStore.getState().activeLine).toBe(0)
      expect(usePlayerStore.getState().playbackState).toBe(playbackState)
    }
    expect(play).not.toHaveBeenCalled()
    expect(pause).not.toHaveBeenCalled()
    act(() => usePlayerStore.setState({ playbackState: 'paused' }))
  })

  it('toggles playback with spacebar after clicking lyrics', async () => {
    render(<PlayerView songId="song1" onBack={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('hello')).toBeTruthy())
    fireEvent.click(screen.getByText('hello'))
    fireEvent.keyDown(window, { code: 'Space', key: ' ' })
    expect(play).toHaveBeenCalled()
    expect(pause).not.toHaveBeenCalled()
  })

  it('does not toggle playback when space is pressed in a text field', async () => {
    render(<PlayerView songId="song1" onBack={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('hello')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: /edit line 1/i }))
    const input = await screen.findByDisplayValue('hello')
    fireEvent.keyDown(input, { code: 'Space', key: ' ' })
    expect(play).not.toHaveBeenCalled()
    expect(pause).not.toHaveBeenCalled()
  })

  it('seeks backward and forward with arrow keys after clicking lyrics', async () => {
    render(<PlayerView songId="song1" onBack={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('hello')).toBeTruthy())
    const helloLine: TimedLine = { startTime: 1, endTime: 3, original: 'hello', translation: '' }
    const helloPlayback = linePlaybackStart(helloLine)
    fireEvent.click(screen.getByText('hello'))
    await waitFor(() => expect(seek.mock.calls.at(-1)?.[0]).toBeCloseTo(helloPlayback))

    seek.mockClear()
    fireEvent.keyDown(window, { code: 'ArrowRight', key: 'ArrowRight' })
    expect(seek.mock.calls.at(-1)?.[0]).toBeCloseTo(helloPlayback + 5)

    seek.mockClear()
    fireEvent.keyDown(window, { code: 'ArrowLeft', key: 'ArrowLeft' })
    expect(seek.mock.calls.at(-1)?.[0]).toBeCloseTo(helloPlayback)
  })

  it('moves to the next and previous lyric with up and down arrows', async () => {
    await db.songs.put({
      id: 'song1', title: 'T', artist: 'A',
      audioStoredPath: 'songs/song1.mp3',
      sources: [{ provider: 'upload', ref: 'song1', hasAudio: true }],
      lyrics: {
        lines: [
          { startTime: 1, endTime: 3, original: 'one', translation: '' },
          { startTime: 5, endTime: 7, original: 'two', translation: '' },
          { startTime: 10, endTime: 12, original: 'three', translation: '' },
        ],
        sourceLanguage: 'en', translationLanguage: 'en', alignmentMode: 'manual',
      },
      syncState: 'synced', createdAt: new Date(),
    } as never)

    render(<PlayerView songId="song1" onBack={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('one')).toBeTruthy())
    const lineOne: TimedLine = { startTime: 1, endTime: 3, original: 'one', translation: '' }
    const lineTwo: TimedLine = { startTime: 5, endTime: 7, original: 'two', translation: '' }
    fireEvent.click(screen.getByText('one'))
    await waitFor(() => expect(seek.mock.calls.at(-1)?.[0]).toBeCloseTo(linePlaybackStart(lineOne)))

    seek.mockClear()
    fireEvent.keyDown(window, { code: 'ArrowDown', key: 'ArrowDown' })
    expect(seek.mock.calls.at(-1)?.[0]).toBeCloseTo(linePlaybackStart(lineTwo))

    seek.mockClear()
    fireEvent.keyDown(window, { code: 'ArrowUp', key: 'ArrowUp' })
    expect(seek.mock.calls.at(-1)?.[0]).toBeCloseTo(linePlaybackStart(lineOne))
  })
})
