import { useState } from 'react'
import type { TimedLine } from '../core/types'

interface Props {
  line: TimedLine
  /** Where an auto end lands right now (next line's start), for the End display. */
  autoEnd: number
  /** Live current playback time — read when the user taps "Set to here". */
  playhead: () => number
  /** Whether audio is currently playing (the looped preview around this line). */
  isPlaying: boolean
  /** Toggle the looped preview playback. */
  onTogglePlay: () => void
  onCommit: (patch: { start: number; end: number | null; shiftRestBy?: number }) => void
  onClose: () => void
  /** Move the looped preview to `center` (seconds) — for hunting a line whose
   * stored time is far from where it actually is, so its onset isn't in the loop. */
  onSeekPreview?: (center: number) => void
  /** A following line exists → the "shift later lines" option is offered. */
  canCascade?: boolean
}

function fmt(t: number): string {
  if (!Number.isFinite(t) || t < 0) return '—'
  const rounded = Math.round(t * 10) / 10
  const m = Math.floor(rounded / 60)
  const s = rounded - m * 60
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}

const round1 = (t: number) => Math.round(t * 10) / 10

const fineBtn =
  'min-h-11 flex-1 rounded-lg border border-cinnabar-800 text-white/70 text-sm tabular-nums touch-manipulation hover:border-cinnabar-accent/50 hover:text-white transition-[color,border-color,transform] duration-150 ease-out active:scale-[0.96]'

/**
 * Play-and-tap line-timing editor. The audio loops around this line (set up by
 * EditMode); the user taps "Set to here" the moment they hear the line begin,
 * then fine-tunes by ±0.1s. Deliberately minimal — no scrub slider, no anchor
 * tabs. End time and the "shift later lines" cascade live behind Advanced so the
 * common case (fix when a line starts) is one obvious action.
 */
export function TimestampPopover({ line, autoEnd, playhead, isPlaying, onTogglePlay, onCommit, onClose, onSeekPreview, canCascade = false }: Props) {
  const hasExplicitEnd = line.endTime > line.startTime
  const [draftStart, setDraftStart] = useState(line.startTime)
  const [draftEnd, setDraftEnd] = useState<number | null>(hasExplicitEnd ? line.endTime : null)
  const [advanced, setAdvanced] = useState(false)
  const [cascade, setCascade] = useState(false)

  const autoEndTarget = Number.isFinite(autoEnd) ? autoEnd : draftStart + 3

  const setStart = (t: number) => {
    const v = round1(Math.max(0, t))
    setDraftStart(v)
    if (draftEnd !== null && draftEnd < v) setDraftEnd(v)
  }
  const setToHere = () => {
    const p = playhead()
    if (Number.isFinite(p)) setStart(p)
  }
  const nudgeStart = (d: number) => setStart(draftStart + d)
  const setEndHere = () => {
    const p = playhead()
    if (Number.isFinite(p)) setDraftEnd(round1(Math.max(draftStart + 0.1, p)))
  }
  // Coarse hunt: move the draft AND the looped preview by a large step, so a line
  // whose stored time is nowhere near its real onset can be found (its onset isn't
  // in the current loop). Then "Set to here" captures the exact moment.
  const jumpPreview = (d: number) => {
    const nv = round1(Math.max(0, draftStart + d))
    setDraftStart(nv)
    if (draftEnd !== null && draftEnd < nv) setDraftEnd(nv)
    onSeekPreview?.(nv)
  }

  const startDelta = round1(draftStart - line.startTime)
  const lineLabel = (line.original || line.translation || '').trim()

  return (
    <div
      className="absolute z-20 mt-1 left-0 right-0 rounded-xl border border-cinnabar-accent/60 bg-cinnabar-900 p-3 space-y-2.5 shadow-lg shadow-black/40"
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
        <button
          type="button"
          onClick={setToHere}
          className="min-h-12 flex-1 rounded-lg bg-cinnabar-accent text-white text-sm font-semibold touch-manipulation transition-transform duration-150 ease-out active:scale-[0.98]"
        >
          Set to here
        </button>
      </div>
      <p className="text-[11px] text-white/45 text-center text-pretty">Tap it the moment you hear this line start — the audio loops so you can retry.</p>

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => nudgeStart(-0.1)} aria-label="Back 0.1 seconds" className={fineBtn}>−0.1s</button>
        <button type="button" onClick={() => nudgeStart(0.1)} aria-label="Forward 0.1 seconds" className={fineBtn}>+0.1s</button>
      </div>

      <button
        type="button"
        onClick={() => setAdvanced((v) => !v)}
        className="w-full min-h-9 text-xs text-white/50 hover:text-white/80 touch-manipulation transition-colors"
        aria-expanded={advanced}
      >
        {advanced ? 'Hide advanced ▴' : 'Advanced ▾'}
      </button>

      {advanced && (
        <div className="space-y-2 rounded-lg bg-cinnabar-950/60 p-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-white/60 text-pretty">Line far off? Move the loop</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => jumpPreview(-5)} aria-label="Move loop back 5 seconds" className="px-2.5 min-h-9 rounded-md border border-cinnabar-800 text-white/70 text-[11px] tabular-nums touch-manipulation">−5s</button>
              <button type="button" onClick={() => jumpPreview(5)} aria-label="Move loop forward 5 seconds" className="px-2.5 min-h-9 rounded-md border border-cinnabar-800 text-white/70 text-[11px] tabular-nums touch-manipulation">+5s</button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-white/60">End</span>
            <span className="tabular-nums text-white/80">{draftEnd === null ? `auto (${fmt(autoEndTarget)})` : fmt(draftEnd)}</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={setEndHere} className="px-2 min-h-9 rounded-md border border-cinnabar-800 text-white/70 text-[11px] touch-manipulation">Set here</button>
              {draftEnd !== null && (
                <button type="button" onClick={() => setDraftEnd(null)} className="px-2 min-h-9 rounded-md bg-cinnabar-900 text-white/60 text-[11px] touch-manipulation" aria-label="Clear end — follow the next line">Auto</button>
              )}
            </div>
          </div>
          {canCascade && (
            <label className="flex items-center gap-2 min-h-9 text-xs text-white/70 touch-manipulation cursor-pointer">
              <input type="checkbox" checked={cascade} onChange={(e) => setCascade(e.target.checked)} className="accent-cinnabar-accent w-4 h-4 shrink-0" />
              <span className="text-pretty">
                Shift later lines by the same amount
                {cascade && startDelta !== 0 && (
                  <span className="text-white/40 tabular-nums"> ({startDelta > 0 ? '+' : '−'}{Math.abs(startDelta)}s)</span>
                )}
              </span>
            </label>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button type="button" onClick={onClose} className="min-h-11 px-4 rounded-lg text-white/50 text-xs touch-manipulation hover:text-white/80 transition-colors">Cancel</button>
        <button
          type="button"
          onClick={() => {
            onCommit({ start: draftStart, end: draftEnd, shiftRestBy: cascade ? startDelta : undefined })
            onClose()
          }}
          className="min-h-11 flex-1 rounded-lg bg-white/10 border border-white/10 text-white text-sm font-medium touch-manipulation hover:bg-white/[0.15] transition-[background-color,transform] duration-150 ease-out active:scale-[0.98]"
        >
          Done
        </button>
      </div>
    </div>
  )
}
