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

describe('TimestampPopover (play & tap)', () => {
  it('shows the current start time', () => {
    renderPopover(line(42))
    expect(screen.getByText('0:42.0')).toBeTruthy()
  })

  it('"Set to here" captures the live playhead as the start', () => {
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit, playhead: () => 12.34 })
    fireEvent.click(screen.getByText('Set to here'))
    expect(screen.getByText('0:12.3')).toBeTruthy() // readout updated
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 12.3, end: null, shiftRestBy: undefined })
  })

  it('fine-nudges the start by ±0.1s', () => {
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit })
    fireEvent.click(screen.getByRole('button', { name: /forward 0\.1 seconds/i }))
    fireEvent.click(screen.getByRole('button', { name: /forward 0\.1 seconds/i }))
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 10.2, end: null, shiftRestBy: undefined })
  })

  it('play/pause button reflects state and toggles playback', () => {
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

  it('keeps End and cascade behind Advanced (common case stays simple)', () => {
    renderPopover(line(10), { canCascade: true })
    expect(screen.queryByText(/shift later lines/i)).toBeNull()
    expect(screen.queryByText(/^End$/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    expect(screen.getByText(/shift later lines/i)).toBeTruthy()
    expect(screen.getByText(/^End$/)).toBeTruthy()
  })

  it('Advanced: sets an explicit end from the playhead', () => {
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit, playhead: () => 15 })
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    fireEvent.click(screen.getByText('Set here'))
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 10, end: 15, shiftRestBy: undefined })
  })

  it('Advanced: cascade commits a shiftRestBy offset', () => {
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit, canCascade: true, playhead: () => 12 })
    fireEvent.click(screen.getByText('Set to here')) // start → 12 (delta +2)
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    fireEvent.click(screen.getByRole('checkbox', { name: /shift later lines/i }))
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 12, end: null, shiftRestBy: 2 })
  })

  it('hides the cascade toggle when there is no following line', () => {
    renderPopover(line(10)) // canCascade defaults false
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    expect(screen.queryByText(/shift later lines/i)).toBeNull()
  })

  it('Advanced "Move loop" hunts a far-off line: jumps the draft and re-centers the preview', () => {
    const onSeekPreview = vi.fn()
    const onCommit = vi.fn()
    renderPopover(line(10), { onCommit, onSeekPreview })
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    fireEvent.click(screen.getByRole('button', { name: /move loop forward 5 seconds/i }))
    expect(onSeekPreview).toHaveBeenCalledWith(15) // loop moved so its onset can be heard
    expect(screen.getByText('0:15.0')).toBeTruthy() // draft followed
    fireEvent.click(screen.getByText('Done'))
    expect(onCommit).toHaveBeenCalledWith({ start: 15, end: null, shiftRestBy: undefined })
  })
})
