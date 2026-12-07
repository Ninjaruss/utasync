import { useRef, type MouseEvent, type TouchEvent } from 'react'

/** Touch-only navigation; vertical scrolling and pinch zoom stay browser-owned. */
export function useLyricSwipe(onStep?: (delta: -1 | 1) => void) {
  const gesture = useRef<{ x: number; y: number; at: number; id: number } | null>(null)
  const suppressClickUntil = useRef(0)
  const hasSelection = () => !!window.getSelection()?.toString()

  return {
    onTouchStart(e: TouchEvent<HTMLElement>) {
      gesture.current = null
      suppressClickUntil.current = 0
      if (!onStep || e.touches.length !== 1 || hasSelection()) return
      if ((e.target as HTMLElement).closest('button, a, input, textarea, [role="dialog"]')) return
      const touch = e.touches[0]
      // Leave the screen edges to browser/OS back and forward gestures.
      if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return
      gesture.current = { x: touch.clientX, y: touch.clientY, at: Date.now(), id: touch.identifier }
    },
    onTouchMove(e: TouchEvent<HTMLElement>) {
      const start = gesture.current
      if (!start) return
      if (e.touches.length !== 1 || hasSelection()) {
        gesture.current = null
        return
      }
      const touch = e.touches[0]
      const dx = Math.abs(touch.clientX - start.x)
      const dy = Math.abs(touch.clientY - start.y)
      // Once a gesture scrolls vertically, it cannot turn into navigation.
      if (dy > 12 && dy >= dx) gesture.current = null
    },
    onTouchEnd(e: TouchEvent<HTMLElement>) {
      const start = gesture.current
      gesture.current = null
      if (!start || !onStep || e.touches.length || hasSelection()) return
      const touch = Array.from(e.changedTouches).find((t) => t.identifier === start.id)
      if (!touch) return
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      if (Date.now() - start.at > 700 || Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return
      // The synthetic click after touchend must not seek to the row underneath
      // the finger or open its dictionary. A fresh touchstart restores taps.
      suppressClickUntil.current = Date.now() + 500
      onStep(dx < 0 ? 1 : -1)
    },
    onTouchCancel() { gesture.current = null },
    onClickCapture(e: MouseEvent<HTMLElement>) {
      if (e.detail > 0 && Date.now() < suppressClickUntil.current) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
  }
}
