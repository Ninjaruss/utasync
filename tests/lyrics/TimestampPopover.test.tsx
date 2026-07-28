import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { TimestampPopover } from '../../src/lyrics/TimestampPopover'
import type { TimedLine } from '../../src/core/types'

const line = (startTime: number, endTime = startTime): TimedLine => ({ startTime, endTime, original: 'a', translation: '' })

const renderPopover = (l: TimedLine, over: Partial<Parameters<typeof TimestampPopover>[0]> = {}) =>
  render(
    <TimestampPopover
      line={l}
      autoEnd={l.startTime + 4}
      playhead={() => 0}
      isPlaying={false}
      onTogglePlay={vi.fn()}
      onCommit={vi.fn()}
      onClose={vi.fn()}
      {...over}
    />,
  )

describe('TimestampPopover (judge-and-nudge)', () => {
  it('shows the current start time', () => {
    renderPopover(line(42))
    expect(screen.getByText('0:42.0')).toBeTruthy()
  })

  it('"Later" moves the start 0.1s later', () => {
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit })
    fireEvent.click(screen.getByText(/Later/))
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 10.1, end: null, shiftRestBy: undefined })
  })

  it('"Earlier" moves the start 0.1s earlier', () => {
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit })
    fireEvent.click(screen.getByRole('button', { name: /earlier/i }))
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 9.9, end: null, shiftRestBy: undefined })
  })

  it('play/pause reflects state and toggles playback', () => {
    const onTogglePlay = vi.fn()
    renderPopover(line(10), { onTogglePlay, isPlaying: false })
    fireEvent.click(screen.getByRole('button', { name: /play preview/i }))
    expect(onTogglePlay).toHaveBeenCalled()
    renderPopover(line(10), { isPlaying: true })
    expect(screen.getByRole('button', { name: /pause preview/i })).toBeTruthy()
  })

  it('Cancel closes without committing', () => {
    const onCommit = vi.fn()
    const onClose = vi.fn()
    renderPopover(line(10), { onCommit, onClose })
    fireEvent.click(screen.getByText('Cancel'))
    expect(onCommit).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps bigger steps, End, and cascade behind Advanced', () => {
    renderPopover(line(10), { canCascade: true })
    expect(screen.queryByText(/shift later lines/i)).toBeNull()
    expect(screen.queryByText(/bigger steps/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    expect(screen.getByText(/bigger steps/i)).toBeTruthy()
    expect(screen.getByText(/shift later lines/i)).toBeTruthy()
  })

  it('Advanced: a bigger step moves the start by 1s', () => {
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit })
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    fireEvent.click(screen.getByRole('button', { name: /later by 1 second/i }))
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 11, end: null, shiftRestBy: undefined })
  })

  it('Advanced: cascade commits a shiftRestBy offset', () => {
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit, canCascade: true })
    fireEvent.click(screen.getByText(/Later/)) // start → 10.1 (delta +0.1)
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    fireEvent.click(screen.getByRole('checkbox', { name: /shift later lines/i }))
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 10.1, end: null, shiftRestBy: 0.1 })
  })

  // Snap to vocal onset — only when the callback is provided (local audio).
  it('does not show snap when snapping is unavailable', () => {
    renderPopover(line(10)) // no onSnapToOnset
    expect(screen.queryByText(/vocal onset/i)).toBeNull()
  })

  it('auto-snaps the start to the detected onset on open', async () => {
    const onSnapToOnset = vi.fn(async () => 11.7)
    renderPopover(line(10), { onSnapToOnset })
    expect(await screen.findByText('0:11.7')).toBeTruthy() // draft moved to the onset
    expect(onSnapToOnset).toHaveBeenCalledWith(10)
    expect(screen.getByText(/Snapped to vocal onset/i)).toBeTruthy()
  })

  it('shows a fallback message when no clear onset is found', async () => {
    const onSnapToOnset = vi.fn(async () => null)
    renderPopover(line(10), { onSnapToOnset })
    expect(await screen.findByText(/No clear onset/i)).toBeTruthy()
  })
})
