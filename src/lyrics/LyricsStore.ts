import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { TimedLine, FuriganaMode, LyricsLayout, ClozeDifficulty } from '../core/types'
import { lineIndexAtPlayhead } from './lineTiming'
import { safeLocalStorage } from '../core/storage/safeLocalStorage'

interface LyricsState {
  lines: TimedLine[]
  activeLine: number
  /** Manual selection is not evidence that a line is sounding. Never persisted. */
  selectedLine: number | null
  swipeHintDismissed: boolean
  dismissSwipeHint: () => void
  furiganaMode: FuriganaMode
  showTranslation: boolean
  lyricsLayout: LyricsLayout
  clozeMode: boolean
  clozeDifficulty: ClozeDifficulty
  setLines: (lines: TimedLine[]) => void
  syncPosition: (position: number) => void
  setFuriganaMode: (mode: FuriganaMode) => void
  setShowTranslation: (on: boolean) => void
  setLyricsLayout: (layout: LyricsLayout) => void
  setClozeMode: (on: boolean) => void
  setClozeDifficulty: (difficulty: ClozeDifficulty) => void
}

function activeLineAtPosition(lines: TimedLine[], position: number): number {
  return lineIndexAtPlayhead(lines, position)
}

export const useLyricsStore = create<LyricsState>()(
  persist(
    (set, get) => ({
      lines: [],
      activeLine: -1,
      selectedLine: null,
      swipeHintDismissed: false,
      dismissSwipeHint: () => set({ swipeHintDismissed: true }),
      furiganaMode: 'furigana',
      showTranslation: true,
      lyricsLayout: 'stacked',
      clozeMode: false,
      clozeDifficulty: 'medium',
      setLines: (lines) => set((state) => ({
        lines,
        activeLine: -1,
        // Background enrichment replaces objects without changing the sheet.
        selectedLine: lines.length === state.lines.length && lines.every((line, i) =>
          line.original === state.lines[i].original && line.translation === state.lines[i].translation &&
          line.startTime === state.lines[i].startTime && line.endTime === state.lines[i].endTime)
          ? state.selectedLine : null,
      })),
      syncPosition: (position) => {
        const { lines, activeLine } = get()
        const next = activeLineAtPosition(lines, position)
        if (next !== activeLine) set({ activeLine: next })
      },
      setFuriganaMode: (furiganaMode) => set({ furiganaMode }),
      setShowTranslation: (showTranslation) => set((state) => ({
        showTranslation,
        // Side-by-side only makes sense with translation visible.
        lyricsLayout: showTranslation ? state.lyricsLayout : 'stacked',
      })),
      setLyricsLayout: (lyricsLayout) => set({ lyricsLayout }),
      setClozeMode: (clozeMode) => set({ clozeMode }),
      setClozeDifficulty: (clozeDifficulty) => set({ clozeDifficulty }),
    }),
    {
      name: 'utasync-lyrics',
      partialize: (s) => ({
        swipeHintDismissed: s.swipeHintDismissed,
        furiganaMode: s.furiganaMode,
        showTranslation: s.showTranslation,
        lyricsLayout: s.lyricsLayout,
        clozeDifficulty: s.clozeDifficulty,
      }),
      storage: createJSONStorage(() => safeLocalStorage),
    }
  )
)
