import { useEffect, useState } from 'react'
import type { TimedLine } from '../core/types'

interface Props {
  line: TimedLine
  /** Where an auto end lands right now (next line's start), for the End display. */
  autoEnd: number
  /** Live current playback time — read only by the End "set to playhead" helper. */
  playhead: () => number
  /** Whether audio is currently playing (the looped preview around this line). */
  isPlaying: boolean
  /** Toggle the looped preview playback. */
  onTogglePlay: () => void
  onCommit: (patch: { start: number; end: number | null }) => void
  onClose: () => void
  /** Move the looped preview to `center` (seconds) after a coarse move or a snap,
   * so the user hears the new position. */
  onSeekPreview?: (center: number) => void
  /** Acoustically detect the nearest sung onset to `near` (seconds); resolves null
   * when there's no audio or no clear onset. Undefined when unavailable. */
  onSnapToOnset?: (near: number) => Promise<number | null>
}

function fmt(t: number): string {
  if (!Number.isFinite(t) || t < 0) return '—'
  const rounded = Math.round(t * 10) / 10
  const m = Math.floor(rounded / 60)
  const s = rounded - m * 60
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}

const round1 = (t: number) => Math.round(t * 10) / 10

const bigStep =
  'min-h-12 flex-1 rounded-lg border border-cinnabar-800 bg-white/[0.03] text-white text-sm font-medium touch-manipulation hover:border-cinnabar-accent/50 transition-[color,border-color,background-color,transform] duration-150 ease-out active:scale-[0.96]'
const smallStep =
  'min-h-10 flex-1 rounded-lg border border-cinnabar-800 text-white/60 text-xs tabular-nums touch-manipulation hover:border-cinnabar-accent/50 hover:text-white transition-[color,border-color,transform] duration-150 ease-out active:scale-[0.96]'

/**
 * Line-timing editor: judge-and-nudge, everything on one surface (no hidden menu).
 * The line loops so the user can hear whether it lit up early or late, then nudges
 * Earlier/Later (0.1s and 1s). A one-tap "Snap to vocal" jumps the start to the
 * nearest acoustic onset (auto on open). Fixing a line auto-corrects the mistimed
 * lines after it (handled by the editor, using the alignment's quality) — no
 * blunt "shift everything" toggle.
 */
export function TimestampPopover({ line, autoEnd, playhead, isPlaying, onTogglePlay, onCommit, onClose, onSeekPreview, onSnapToOnset }: Props) {
  const hasExplicitEnd = line.endTime > line.startTime
  const [draftStart, setDraftStart] = useState(line.startTime)
  const [draftEnd, setDraftEnd] = useState<number | null>(hasExplicitEnd ? line.endTime : null)
  const [snapState, setSnapState] = useState<'idle' | 'finding' | 'snapped' | 'none'>('idle')

  const autoEndTarget = Number.isFinite(autoEnd) ? autoEnd : draftStart + 3

  const setStart = (t: number) => {
    const v = round1(Math.max(0, t))
    setDraftStart(v)
    if (draftEnd !== null && draftEnd < v) setDraftEnd(v)
    return v
  }
  // Earlier = the line comes on sooner (smaller start); Later = larger start.
  const nudge = (d: number) => setStart(draftStart + d)
  // Coarse move: shift the draft AND re-center the loop so the user hears there.
  const jump = (d: number) => {
    const v = setStart(draftStart + d)
    onSeekPreview?.(v)
  }
  const setEndHere = () => {
    const p = playhead()
    if (Number.isFinite(p)) setDraftEnd(round1(Math.max(draftStart + 0.1, p)))
  }
  const snap = async (near: number) => {
    if (!onSnapToOnset || snapState === 'finding') return
    setSnapState('finding')
    const onset = await onSnapToOnset(near)
    if (onset != null && Number.isFinite(onset)) {
      const v = setStart(onset)
      onSeekPreview?.(v)
      setSnapState('snapped')
    } else {
      setSnapState('none')
    }
  }
  // Auto-snap to the vocal onset when the editor opens — deferred so it doesn't
  // set state synchronously inside the effect.
  useEffect(() => {
    const id = setTimeout(() => void snap(line.startTime), 0)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const lineLabel = (line.original || line.translation || '').trim()

  return (
    <div
      className="absolute z-20 mt-1 left-0 right-0 rounded-xl border border-cinnabar-accent/60 bg-cinnabar-900 p-3 space-y-2 shadow-lg shadow-black/40"
      onClick={(e) => e.stopPropagation()}
    >
      {lineLabel && <p className="text-xs text-white/40 truncate">{lineLabel}</p>}

      <div className="flex items-center justify-center gap-2">
        <span className="text-2xl font-semibold tabular-nums text-white">{fmt(draftStart)}</span>
        <span className="text-xs text-white/40">start</span>
      </div>

      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
          className="min-h-12 w-12 shrink-0 flex items-center justify-center rounded-lg border border-cinnabar-800 text-white/80 touch-manipulation hover:border-cinnabar-accent/50 transition-[color,border-color,transform] duration-150 ease-out active:scale-[0.96]"
        >
          {isPlaying ? (
            <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="4" y="3" width="3" height="10" rx="1" /><rect x="9" y="3" width="3" height="10" rx="1" /></svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="translate-x-[1px]"><path d="M5 3.5v9l7-4.5-7-4.5Z" /></svg>
          )}
        </button>
        <button type="button" onClick={() => nudge(-0.1)} aria-label="Earlier by 0.1 seconds" className={bigStep}>◀ Earlier</button>
        <button type="button" onClick={() => nudge(0.1)} aria-label="Later by 0.1 seconds" className={bigStep}>Later ▶</button>
      </div>

      <div className="flex items-stretch gap-2">
        <button type="button" onClick={() => jump(-1)} aria-label="Earlier by 1 second" className={smallStep}>◀ 1 sec</button>
        <button type="button" onClick={() => jump(1)} aria-label="Later by 1 second" className={smallStep}>1 sec ▶</button>
      </div>

      <p className="text-[11px] text-white/45 text-center text-pretty">
        The line loops — nudge until the highlight matches the singing. Fixing it also corrects the mistimed lines after it.
      </p>

      {onSnapToOnset && (
        <button
          type="button"
          onClick={() => snap(draftStart)}
          disabled={snapState === 'finding'}
          className="w-full min-h-10 rounded-lg border border-dashed border-cinnabar-accent/50 text-cinnabar-accent text-xs font-medium touch-manipulation hover:bg-cinnabar-accent/10 disabled:opacity-60 transition-[color,background-color] duration-150"
        >
          {snapState === 'finding' ? 'Finding vocal onset…'
            : snapState === 'snapped' ? '⌖ Snapped to vocal onset — tap to redo'
            : snapState === 'none' ? 'No clear onset here — nudge manually'
            : '⌖ Snap to vocal onset'}
        </button>
      )}

      <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
        <span className="text-white/50">End</span>
        <span className="tabular-nums text-white/80 flex-1 text-center">{draftEnd === null ? `auto (${fmt(autoEndTarget)})` : fmt(draftEnd)}</span>
        <div className="flex gap-1.5">
          <button type="button" onClick={setEndHere} className="px-2 min-h-9 rounded-md border border-cinnabar-800 text-white/70 text-[11px] touch-manipulation">Set to playhead</button>
          {draftEnd !== null && (
            <button type="button" onClick={() => setDraftEnd(null)} className="px-2 min-h-9 rounded-md bg-cinnabar-950 text-white/60 text-[11px] touch-manipulation" aria-label="Clear end — follow the next line">Auto</button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 pt-0.5">
        <button type="button" onClick={onClose} className="min-h-11 px-4 rounded-lg text-white/50 text-xs touch-manipulation hover:text-white/80 transition-colors">Cancel</button>
        <button
          type="button"
          onClick={() => { onCommit({ start: draftStart, end: draftEnd }); onClose() }}
          className="min-h-11 flex-1 rounded-lg bg-cinnabar-accent text-cinnabar-950 text-sm font-semibold touch-manipulation transition-transform duration-150 ease-out active:scale-[0.98]"
        >
          Done
        </button>
      </div>
    </div>
  )
}
