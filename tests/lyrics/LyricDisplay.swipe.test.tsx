import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { LyricDisplay } from '../../src/lyrics/LyricDisplay'
import { useLyricsStore } from '../../src/lyrics/LyricsStore'

beforeEach(() => {
  useLyricsStore.setState({ activeLine: 0, clozeMode: false, furiganaMode: 'none', lines: [
    { original: 'First line', translation: '', startTime: 1, endTime: 3 },
    { original: 'Next line', translation: '', startTime: 3, endTime: 6 },
  ] })
})
const touch = (clientX: number, clientY = 120, identifier = 1) => ({ clientX, clientY, identifier })
function drag(target: Element, from = touch(220), to = touch(100)) {
  fireEvent.touchStart(target, { touches: [from] })
  fireEvent.touchMove(target, { touches: [to] })
  fireEvent.touchEnd(target, { touches: [], changedTouches: [to] })
}
function setup(armingAB?: 'a' | 'b') {
  const onStepLine = vi.fn()
  const onLineClick = vi.fn()
  render(<LyricDisplay onStepLine={onStepLine} onLineClick={onLineClick} armingAB={armingAB} />)
  return { onStepLine, onLineClick, region: screen.getByRole('region', { name: 'Lyrics' }) }
}

describe('lyric swipe navigation', () => {
  it('steps once per deliberate horizontal swipe, in both directions', () => {
    const { region, onStepLine } = setup()
    drag(region)
    expect(onStepLine).toHaveBeenLastCalledWith(1)
    drag(region, touch(100), touch(220))
    expect(onStepLine).toHaveBeenLastCalledWith(-1)
    expect(onStepLine).toHaveBeenCalledTimes(2)
  })
  it('leaves small movements, vertical scrolls, diagonals and screen edges alone', () => {
    const { region, onStepLine } = setup()
    for (const [from, to] of [
      [touch(220), touch(200)], [touch(220), touch(210, 260)],
      [touch(220), touch(120, 200)], [touch(10), touch(180)],
      [touch(window.innerWidth - 10), touch(180)],
    ]) drag(region, from, to)
    expect(onStepLine).not.toHaveBeenCalled()
  })
  it('cannot turn a vertical scroll into a swipe at release', () => {
    const { region, onStepLine } = setup()
    fireEvent.touchStart(region, { touches: [touch(220)] })
    fireEvent.touchMove(region, { touches: [touch(220, 180)] })
    fireEvent.touchEnd(region, { touches: [], changedTouches: [touch(100)] })
    expect(onStepLine).not.toHaveBeenCalled()
  })
  it('ignores multi-touch and cancelled gestures', () => {
    const { region, onStepLine } = setup()
    fireEvent.touchStart(region, { touches: [touch(220)] })
    fireEvent.touchMove(region, { touches: [touch(180), touch(200, 160, 2)] })
    fireEvent.touchEnd(region, { touches: [], changedTouches: [touch(100)] })
    fireEvent.touchStart(region, { touches: [touch(220)] })
    fireEvent.touchCancel(region)
    fireEvent.touchEnd(region, { touches: [], changedTouches: [touch(100)] })
    expect(onStepLine).not.toHaveBeenCalled()
  })
  it('ignores long presses and text selection', () => {
    const { region, onStepLine } = setup()
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    fireEvent.touchStart(region, { touches: [touch(220)] })
    now.mockReturnValue(2000)
    fireEvent.touchEnd(region, { touches: [], changedTouches: [touch(100)] })
    now.mockRestore()
    const selection = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => 'selected text' } as Selection)
    drag(region)
    selection.mockRestore()
    expect(onStepLine).not.toHaveBeenCalled()
  })
  it('suppresses a swipe-generated click, then allows a fresh tap', () => {
    const { onLineClick, onStepLine } = setup()
    const row = screen.getByRole('button', { name: 'Jump to Next line' })
    drag(row)
    fireEvent.click(row, { detail: 1 })
    expect(onLineClick).not.toHaveBeenCalled()
    expect(onStepLine).toHaveBeenCalledOnce()
    fireEvent.touchStart(row, { touches: [touch(220)] })
    fireEvent.touchEnd(row, { touches: [], changedTouches: [touch(220)] })
    fireEvent.click(row, { detail: 1 })
    expect(onLineClick).toHaveBeenCalledOnce()
  })
  it('keeps keyboard activation available immediately after a swipe', () => {
    const { region, onLineClick } = setup()
    drag(region)
    fireEvent.click(screen.getByRole('button', { name: 'Jump to Next line' }), { detail: 0 })
    expect(onLineClick).toHaveBeenCalledOnce()
  })
  it('does not navigate while placing a loop point', () => {
    const { region, onStepLine } = setup('a')
    drag(region)
    expect(onStepLine).not.toHaveBeenCalled()
  })
})
