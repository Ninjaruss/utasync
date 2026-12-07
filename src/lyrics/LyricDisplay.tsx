import { useCallback, useEffect, useRef, useState } from 'react'
import { useLyricsStore } from './LyricsStore'
import { useSettingsStore } from '../settings/SettingsStore'
import type { TimedLine, FuriganaMode, ReadingMode, Token, GrammarAnnotation, ClozeDifficulty } from '../core/types'
import { ClozeOverlay } from '../cloze/ClozeOverlay'
import { hasClozeBlanks } from '../cloze/ClozeEngine'
import { isSameText, hasVisibleTranslation } from './bilingual'
import { colorForToken, colorForTranslationWord, splitTranslationLines } from '../language/wordColors'
import { resolveTokenReading, lineRomajiFromTokens } from './readingDisplay'
import type { ABLoop, ABLoopPlaylistEntry } from '../core/types'
import { isABLoopActive, lyricLoopHighlight, type LyricLoopHighlight } from '../player/abLoopUtils'
import { lyricRowLoopRegion, lyricRowPlayheadActive, lyricRowPlaylistCurrent, lyricRowPlaylistRegion } from '../core/ui/toolbarClasses'
import { WordLookupPopover } from './WordLookupPopover'
import { TranslationRepairPopover, type RepairCandidate } from './TranslationRepairPopover'
import { hasJapanese } from '../language/japanese/wordLookup'
import { prefersReducedMotion } from '../core/ui/reducedMotion'
import { groupRanges } from './translationGroups'
import { useLyricSwipe } from './useLyricSwipe'
import { lineHasTiming } from './lineTiming'

const lyricTextTransition =
  'transition-[color,font-size,font-weight,text-shadow] duration-300 ease-out'
const lyricLineTransition =
  'transition-[padding] duration-300 ease-out'

type HoveredPair = { source?: number; target?: number }

type StudyWordTap = WordTap & { lineIndex: number; original: string; startTime: number; canResume: boolean }

interface WordTap {
  token: Token
  rect: DOMRect
  /** Grammar pattern covering this token, when the line has one. Carried on the
   * tap because the popover is the only tap-driven surface anchored to a token —
   * the previous renderer for these was hover-only, so on a phone the hints were
   * computed for every line of every song and could never be read. */
  grammar?: { pattern: string; explanation: string }
}

const tokenBorderStyle = (color: string | null, highlighted = false) => {
  if (!color && !highlighted) return undefined
  return {
    borderBottomColor: color ?? 'rgba(255,255,255,0.35)',
    borderBottomWidth: highlighted ? '3px' : '2px',
    borderBottomStyle: 'solid' as const,
    ...(highlighted ? { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: '2px' } : {}),
  }
}

function isSourceHighlighted(tokenIndex: number, tokens: Token[], hovered: HoveredPair | null): boolean {
  if (!hovered) return false
  if (hovered.source === tokenIndex) return true
  if (hovered.target !== undefined) return tokens[tokenIndex].alignmentIndices?.includes(hovered.target) ?? false
  return false
}

function isTranslationHighlighted(wordIndex: number, tokens: Token[], hovered: HoveredPair | null): boolean {
  if (!hovered) return false
  if (hovered.target === wordIndex) return true
  if (hovered.source !== undefined) return tokens[hovered.source].alignmentIndices?.includes(wordIndex) ?? false
  return false
}

function ColoredTokens({
  tokens,
  withFurigana,
  withColoring,
  readingMode,
  hovered,
  onHover,
  onWordTap,
  grammarAnnotations,
}: {
  tokens: Token[]
  withFurigana: boolean
  withColoring: boolean
  readingMode: ReadingMode
  hovered: HoveredPair | null
  onHover: (pair: HoveredPair | null) => void
  onWordTap?: (tap: WordTap) => void
  grammarAnnotations?: GrammarAnnotation[]
}) {
  return (
    <>
      {tokens.map((token, i) => {
        const color = withColoring ? colorForToken(tokens, i) : null
        const highlighted = withColoring && isSourceHighlighted(i, tokens, hovered)
        const resolved = withFurigana ? resolveTokenReading(token, readingMode) : null
        const reading = resolved?.ruby ?? null
        const rubyTitle = resolved?.title
        const rubyClass = resolved?.source === 'sung'
          ? 'reading-audio'
          : token.readingMismatch
            ? 'reading-mismatch'
            : undefined
        // Only words that actually have a dictionary entry become controls, so
        // Tab doesn't stop on every particle and punctuation mark.
        const lookupable = !!onWordTap && hasJapanese(token.surface)
        const grammar = grammarAnnotations?.find((a) => a.tokenIndices.includes(i))
        const openLookup = (el: HTMLElement) =>
          onWordTap?.({
            token,
            rect: el.getBoundingClientRect(),
            grammar: grammar ? { pattern: grammar.pattern, explanation: grammar.explanation } : undefined,
          })
        return (
          <span
            key={i}
            className="yomitan-text"
            style={tokenBorderStyle(color, highlighted)}
            onMouseEnter={() => onHover({ source: i })}
            onMouseLeave={() => onHover(null)}
            // role/tabIndex rather than a real <button>: a button resets the
            // ruby/inline typography the lyric line depends on.
            role={lookupable ? 'button' : undefined}
            tabIndex={lookupable ? 0 : undefined}
            aria-label={lookupable ? `Look up ${token.surface}` : undefined}
            onKeyDown={lookupable ? (e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              e.stopPropagation()
              openLookup(e.currentTarget)
            } : undefined}
            onClick={onWordTap ? (e) => {
              if (!hasJapanese(token.surface)) return
              e.stopPropagation()
              openLookup(e.currentTarget)
            } : undefined}
          >
            {reading ? (
              <ruby className={rubyClass} title={rubyTitle}>
                {token.surface}
                <rt>{reading}</rt>
              </ruby>
            ) : (
              token.surface
            )}
          </span>
        )
      })}
    </>
  )
}

interface Props {
  onLineClick: (line: TimedLine) => void
  onStepLine?: (delta: -1 | 1) => void
  onStudyStart?: () => boolean
  onStudyResume?: () => void
  abLoop?: ABLoop
  position?: number
  playlistActive?: boolean
  playlistEntries?: ABLoopPlaylistEntry[]
  playlistIndex?: number
  /** Set while the user is placing an A or B loop point by tapping a line. */
  armingAB?: 'a' | 'b' | null
  /** Pasted translation lines the fitter could not place anywhere (Task 11
   * Step 0/6) — drives the "N lines weren't placed" affordance and feeds the
   * repair popover's candidate list. */
  unplacedTranslations?: { text: string; afterLineIndex: number }[]
  /** True when the last translation fit's pairing `method` was 'mismatch' — the
   * fitter couldn't localize which row went wrong, so every translated row is
   * flagged rather than none (a structural fact, never `translationConfidence`
   * — that score measured AUC 0.399 on this population, below chance). */
  translationMismatch?: boolean
  /** Score repair candidates for one flagged row (nearby translations + the
   * unplaced lines), via the cached embedder. Owned by the caller — it needs
   * the full-song context this component doesn't hold. */
  onFetchRepairCandidates?: (lineIndex: number) => Promise<RepairCandidate[]>
  /** Commit a chosen replacement translation for one row. */
  /** Commit a chosen replacement. `source` says where the text came from:
   * 'unplaced' means it was one of the pasted lines the fitter could not place,
   * which the caller must then drop from that list — otherwise the promoted
   * line keeps rendering as an unplaced note as well. */
  onChooseRepair?: (lineIndex: number, text: string, source: RepairCandidate['source']) => void
}

/** Renders the Japanese (primary) text honoring the furigana/romaji mode. */
function PrimaryText({ line, isActive, isSelected = false, furiganaMode, readingMode, colored, hovered, onHover, onWordTap, cloze }: {
  line: TimedLine
  isActive: boolean
  isSelected?: boolean
  furiganaMode: FuriganaMode
  readingMode: ReadingMode
  colored: boolean
  hovered: HoveredPair | null
  onHover: (pair: HoveredPair | null) => void
  onWordTap?: (tap: WordTap) => void
  /** Set on the active line while cloze drilling. */
  cloze?: { difficulty: ClozeDifficulty; revealed: boolean }
}) {
  const sizeClass = isActive || isSelected ? 'text-xl sm:text-2xl font-semibold text-white' : 'text-base font-normal text-white/55 group-hover:text-white/75'
  const lineHoverClass = 'group-hover:underline decoration-white/30 underline-offset-4'
  const showFurigana = furiganaMode === 'furigana'
  const useTokenRender = line.tokens && line.tokens.length > 0 && (colored || showFurigana || (!!onWordTap && hasJapanese(line.original)))

  // Blanks replace the line entirely: furigana, colouring and lookup would each
  // give the answer away.
  if (cloze) {
    return <ClozeOverlay line={line} difficulty={cloze.difficulty} revealed={cloze.revealed} />
  }

  if (showFurigana && line.furigana && !useTokenRender) {
    return (
      <div
        lang="ja"
        className={['font-jp furigana-text yomitan-text select-text', lyricTextTransition, sizeClass, lineHoverClass].join(' ')}
        style={isActive ? { textShadow: '0 0 20px rgba(248,113,113,0.5)' } : undefined}
        dangerouslySetInnerHTML={{ __html: line.furigana }}
      />
    )
  }

  return (
    <div
      lang="ja"
      className={['font-jp yomitan-text select-text', lyricTextTransition, showFurigana ? 'furigana-text' : '', sizeClass, lineHoverClass].join(' ')}
      style={isActive ? { textShadow: '0 0 20px rgba(248,113,113,0.5)' } : undefined}
    >
      {useTokenRender ? (
        <ColoredTokens
          tokens={line.tokens!}
          withFurigana={showFurigana}
          withColoring={colored}
          readingMode={readingMode}
          hovered={hovered}
          onHover={onHover}
          onWordTap={onWordTap}
          grammarAnnotations={line.grammarAnnotations}
        />
      ) : (
        line.original
      )}
      {furiganaMode === 'romaji' && (() => {
        const romaji = line.tokens?.length ? lineRomajiFromTokens(line.tokens, readingMode) : line.reading
        return romaji && !isSameText(romaji, line.original) ? (
          <div className={isActive ? 'text-sm text-cinnabar-accent/80 mt-1' : 'text-xs text-white/50 mt-0.5'}>
            {romaji}
          </div>
        ) : null
      })()}
    </div>
  )
}

function ColoredTranslation({
  line,
  hovered,
  onHover,
}: {
  line: TimedLine
  hovered: HoveredPair | null
  onHover: (pair: HoveredPair | null) => void
}) {
  const translationLineWords = splitTranslationLines(line.translation)
  if (!line.tokens) return <>{line.translation}</>

  const lineOffsets: number[] = []
  translationLineWords.reduce((offset, words) => {
    lineOffsets.push(offset)
    return offset + words.length
  }, 0)

  return (
    <>
      {translationLineWords.map((words, lineIdx) => {
        const wordOffset = lineOffsets[lineIdx]
        const lineEl = words.map((word, i) => {
          const globalIndex = wordOffset + i
          const color = colorForTranslationWord(line.tokens!, globalIndex)
          const highlighted = isTranslationHighlighted(globalIndex, line.tokens!, hovered)
          return (
            <span
              key={globalIndex}
              style={tokenBorderStyle(color, highlighted)}
              onMouseEnter={() => onHover({ target: globalIndex })}
              onMouseLeave={() => onHover(null)}
            >
              {word}{i < words.length - 1 ? ' ' : ''}
            </span>
          )
        })
        return (
          <span key={lineIdx}>
            {lineEl}
            {lineIdx < translationLineWords.length - 1 ? <br /> : null}
          </span>
        )
      })}
    </>
  )
}

function loopHighlightClass(highlight: LyricLoopHighlight | null, isActive: boolean): string {
  if (isActive) return ''
  switch (highlight) {
    case 'ab': return lyricRowLoopRegion
    case 'playlist': return lyricRowPlaylistRegion
    case 'playlist-current': return lyricRowPlaylistCurrent
    default: return ''
  }
}

function Line({ line, lineIndex, isActive, isSelected, isStudied, loopHighlight, onLineClick, lineRef, onWordTap, armingAB, cloze, onReveal, groupRole = 'solo', flagged = false, onFetchRepairCandidates, onChooseRepair }: {
  line: TimedLine
  /** This row's position in `lines` — identifies it to the repair callbacks. */
  lineIndex: number
  isActive: boolean
  isSelected: boolean
  isStudied: boolean
  loopHighlight: LyricLoopHighlight | null
  onLineClick: (line: TimedLine) => void
  lineRef?: React.Ref<HTMLDivElement>
  onWordTap?: (tap: WordTap) => void
  armingAB?: 'a' | 'b' | null
  cloze?: { difficulty: ClozeDifficulty; revealed: boolean }
  onReveal?: () => void
  /** Position within a shared translationGroup (Task 4/7): 'solo' for an
   * ungrouped row (today's behavior), 'start' for the row that renders the
   * shared translation, 'member' for a later row in the group, which shows a
   * bracket tying it back to 'start' instead of repeating the text. */
  groupRole?: 'solo' | 'start' | 'member'
  /** Structural-fact marker (Task 11) — a hole in an otherwise-translated song,
   * or a song-wide pairing 'mismatch'. Never driven by translationConfidence. */
  flagged?: boolean
  onFetchRepairCandidates?: (lineIndex: number) => Promise<RepairCandidate[]>
  /** Commit a chosen replacement. `source` says where the text came from:
   * 'unplaced' means it was one of the pasted lines the fitter could not place,
   * which the caller must then drop from that list — otherwise the promoted
   * line keeps rendering as an unplaced note as well. */
  onChooseRepair?: (lineIndex: number, text: string, source: RepairCandidate['source']) => void
}) {
  const { furiganaMode, showTranslation, lyricsLayout } = useLyricsStore()
  const readingMode = useSettingsStore((s) => s.readingMode)
  const [hoveredPair, setHoveredPair] = useState<HoveredPair | null>(null)
  const [repairOpen, setRepairOpen] = useState(false)
  const [repairCandidates, setRepairCandidates] = useState<RepairCandidate[]>([])
  // Anchor for the repair popover's fixed positioning (escapes the scroll list).
  const repairAnchorRef = useRef<HTMLDivElement>(null)
  const hasTranslation = hasVisibleTranslation(line)
  // A line whose translation duplicates the original has no second column, so it falls back to the stacked layout even in side-by-side mode.
  const sideBySide = lyricsLayout === 'sideBySide' && hasTranslation
  const colored = hasTranslation && (sideBySide || showTranslation)
  const translationHoverClass = isActive
    ? 'group-hover:underline decoration-white/25 underline-offset-4'
    : 'group-hover:underline group-hover:text-white/60 decoration-white/20 underline-offset-4'

  const showTranslationArea = hasTranslation && (showTranslation || sideBySide)
  /* An unrevealed drill hides the SECOND LANGUAGE too, for the same reason word
   * lookup stands down (see PrimaryText): leaving "snow falls" under a blanked
   * 「雪が降る」 means Reveal gives the answer away for free — and a 'member' row's
   * bracket carries the same string in an sr-only span, so it leaks to a screen
   * reader even when it is visually just a bar. */
  const drillHidden = !!cloze && !cloze.revealed
  // A grouped row's shared translation renders once, on the 'start' row; a
  // 'member' row shows a bracket tying it back up to 'start' instead of
  // repeating (or blanking) the same text.
  const translationEl = showTranslationArea && groupRole !== 'member' && !drillHidden ? (
    <div
      lang="en"
      translate="no"
      className={[
      lyricTextTransition,
      isActive ? 'text-base italic text-white/70' : 'text-sm italic text-white/55',
      sideBySide ? 'text-left' : 'mt-1.5',
      translationHoverClass,
      'text-pretty select-text',
      line.translation.includes('\n') ? 'whitespace-pre-line' : '',
    ].join(' ')}>
      {colored && line.tokens ? (
        <ColoredTranslation line={line} hovered={hoveredPair} onHover={setHoveredPair} />
      ) : (
        line.translation
      )}
    </div>
  ) : null

  // The bracket's decorative bar is aria-hidden (nothing to describe visually),
  // but the row's own translation text — the same shared string 'start' shows —
  // still needs to reach assistive tech, or a screen-reader user gets no
  // translation at all for this row (MUST-FIX DEFERRED).
  const groupBracketEl = showTranslationArea && groupRole === 'member' && !drillHidden ? (
    <div
      data-testid="group-bracket"
      className={[sideBySide ? 'text-left' : 'mt-1.5', 'flex items-center', isActive ? 'h-5' : 'h-4'].join(' ')}
    >
      <span aria-hidden="true" className="inline-block w-0.5 h-full rounded-full bg-white/15" />
      <span className="sr-only">{line.translation}</span>
    </div>
  ) : null

  // Structural-fact marker (Task 11): a hole (no translation on an otherwise-
  // translated song) or a song-wide pairing mismatch. A dotted underline —
  // deliberately not a colour or dim treatment, since ColoredTranslation
  // already spends colour on token-alignment meaning, and deliberately
  // distinct from the timing needs_review flag shown in Edit mode. Suppressed
  // during cloze drilling (nothing here should hint at the blanked answer) and
  // on a translation-sharing 'member' row (the flag belongs to 'start', which
  // owns the actual text this would repair).
  const translationDisplayOn = showTranslation || sideBySide
  const showFlag = flagged && translationDisplayOn && !cloze && groupRole !== 'member'

  const openRepair = async (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation()
    setRepairOpen(true)
    if (!onFetchRepairCandidates) return
    try {
      setRepairCandidates(await onFetchRepairCandidates(lineIndex))
    } catch {
      setRepairCandidates([])
    }
  }

  const flagEl = showFlag ? (
    <div ref={repairAnchorRef} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={openRepair}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          void openRepair(e)
        }}
        aria-label={hasTranslation
          ? `Check translation for line ${lineIndex + 1}`
          : `Translation missing for line ${lineIndex + 1}`}
        className={[
          sideBySide ? 'text-left' : '',
          'mt-1 text-[11px] touch-manipulation underline decoration-dotted decoration-current underline-offset-4',
          /* One colour for both states: this flag is a control, and at 11px it
             needs AA (4.5:1) whether or not its row is the active one — the old
             white/40 measured 3.72:1. */
          'text-white/55 hover:text-white/75',
        ].join(' ')}
      >
        {hasTranslation ? 'Check this translation' : 'Translation missing'}
      </button>
      {repairOpen && (
        <TranslationRepairPopover
          lineIndex={lineIndex}
          candidates={repairCandidates}
          onChoose={(text, source) => { onChooseRepair?.(lineIndex, text, source); setRepairOpen(false) }}
          onClose={() => setRepairOpen(false)}
          anchorRef={repairAnchorRef}
        />
      )}
    </div>
  ) : null

  /* The row becomes a control except when its own words already are — nesting a
   * button inside a button is invalid, and there is nothing to seek to on the
   * line you are already on. While a loop point is being armed every row is a
   * target, including the active one, so word lookup steps aside. */
  const rowIsControl = (!isActive && !isStudied && !(isSelected && onWordTap)) || !!armingAB
  const rowLabel = armingAB
    ? `Set loop point ${armingAB.toUpperCase()} at ${line.original || line.translation}`
    : lineHasTiming(line) ? `Jump to ${line.original || line.translation}` : `Select untimed lyric: ${line.original || line.translation}`

  return (
    <div
      ref={lineRef}
      /* Stable hook for the dev sync harness: it has to be able to say WHICH row
       * is glowing, not just which text, to tell a stale highlight from a glow
       * that leaked onto the wrong row. */
      data-line-index={lineIndex}
      data-selected={isSelected || undefined}
      aria-current={isActive ? 'true' : undefined}
      onClick={(e) => { e.stopPropagation(); onLineClick(line) }}
      role={rowIsControl ? 'button' : undefined}
      tabIndex={rowIsControl ? 0 : undefined}
      aria-label={rowIsControl ? rowLabel : undefined}
      onKeyDown={rowIsControl ? (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        onLineClick(line)
      } : undefined}
      className={[
        'group relative cursor-pointer rounded-xl px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cinnabar-accent/60',
        lyricLineTransition,
        isActive || isSelected || isStudied ? 'py-4 sm:py-6' : 'py-2.5 sm:py-3',
        sideBySide ? 'text-left' : 'text-center',
        'hover:bg-white/[0.04] active:bg-white/[0.06]',
        loopHighlightClass(loopHighlight, isActive),
        isActive ? lyricRowPlayheadActive : '',
        isSelected || (isStudied && !isActive) ? 'outline outline-1 outline-dashed outline-white/50 bg-white/[0.04]' : '',
      ].join(' ')}
    >
      {isSelected && <p role="status" className="mb-2 text-xs text-white/65">Selected · no timing</p>}
      {isStudied && !isSelected && <p className="mb-2 text-xs text-white/65">Studying this line</p>}
      {isActive && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-3 bottom-3 w-1 rounded-full bg-cinnabar-accent pointer-events-none"
        />
      )}
      {sideBySide ? (
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 sm:gap-4 items-baseline max-w-3xl mx-auto w-full px-1">
          <PrimaryText
            line={line}
            isActive={isActive}
            isSelected={isSelected || isStudied}
            furiganaMode={furiganaMode}
            readingMode={readingMode}
            colored={colored}
            hovered={hoveredPair}
            onHover={setHoveredPair}
            onWordTap={onWordTap}
            cloze={cloze}
          />
          {translationEl}
          {groupBracketEl}
          {flagEl}
        </div>
      ) : (
        <div className={sideBySide ? '' : 'max-w-2xl mx-auto w-full'}>
          <PrimaryText
            line={line}
            isActive={isActive}
            isSelected={isSelected || isStudied}
            furiganaMode={furiganaMode}
            readingMode={readingMode}
            colored={colored}
            hovered={hoveredPair}
            onHover={setHoveredPair}
            onWordTap={onWordTap}
            cloze={cloze}
          />
          {translationEl}
          {groupBracketEl}
          {flagEl}
        </div>
      )}
      {/* Reveal is its own control rather than a tap on the line: the row seeks,
          and losing your place because you wanted the answer would be a poor
          trade during a drill. */}
      {cloze && !cloze.revealed && onReveal && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onReveal() }}
          /* The row itself treats Enter/Space as "seek here", and while a loop
             point is being armed it treats them as "place the point" — so a
             keyboard Reveal would both reveal the answer and move the playhead
             (or drop a loop point) onto the row. The button owns its keys. */
          onKeyDown={(e) => e.stopPropagation()}
          className="mt-2 min-h-11 px-4 rounded-full border border-cinnabar-accent/50 text-cinnabar-accent text-xs font-medium touch-manipulation active:scale-[0.97] transition-transform"
        >
          Reveal
        </button>
      )}
    </div>
  )
}

/** Quiet, non-blocking affordance for pasted translation lines the fitter
 * couldn't place anywhere (Task 11 Step 6). Collapsed by default; tapping the
 * summary opens the list, positioned in context by afterLineIndex rather than
 * dumped in a nameless tail. */
function UnplacedTranslationsNote({ entries }: { entries: { text: string }[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="max-w-2xl mx-auto w-full px-1 py-1 text-center">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
        aria-expanded={open}
        className="text-[11px] text-white/55 hover:text-white/75 underline decoration-dotted decoration-current underline-offset-4 touch-manipulation"
      >
        {entries.length} {entries.length === 1 ? 'line' : 'lines'} weren&apos;t placed
      </button>
      {open && (
        <ul className="mt-1.5 space-y-1 text-left max-w-md mx-auto">
          {entries.map((e, i) => (
            <li
              key={i}
              className="text-xs text-white/55 italic px-2.5 py-1.5 rounded-lg bg-cinnabar-950/60 border border-cinnabar-800/60 text-pretty"
            >
              {e.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function LyricDisplay({
  onLineClick,
  onStepLine,
  onStudyStart,
  onStudyResume,
  abLoop,
  position: _position,
  playlistActive = false,
  playlistEntries = [],
  playlistIndex = 0,
  armingAB = null,
  unplacedTranslations,
  translationMismatch = false,
  onFetchRepairCandidates,
  onChooseRepair,
}: Props) {
  const { lines, activeLine, selectedLine, clozeMode, clozeDifficulty, swipeHintDismissed, dismissSwipeHint } = useLyricsStore()
  /* Which row the user has revealed, held as the row itself rather than a bare
   * index. Holding the index is what makes moving to the next line re-blank on
   * its own, with no effect syncing state back from the playhead — but the index
   * alone goes stale: this component is reused across songs (App swaps songId
   * rather than remounting), and `lines` is also replaced by background
   * enrichment and by the phrasing regroup. A stale index then "revealed"
   * whichever row now sat at that position, showing that line's answer with no
   * Reveal button and no way to get the drill back. Pinning the line's own text
   * and start time means a replaced line simply stops matching, while an
   * enrichment pass over the same lines keeps the reveal. */
  const [revealedRow, setRevealedRow] = useState<{ index: number; original: string; startTime: number } | null>(null)
  const isRevealed = (index: number, line: TimedLine) =>
    revealedRow?.index === index &&
    revealedRow.original === line.original &&
    revealedRow.startTime === line.startTime
  // Switching the drill off and on again is a fresh attempt, not the "moved on
  // to the next line" case the row identity is designed to handle — without this
  // the row came back already revealed, with the answer on screen. Adjusted
  // during render rather than in an effect: this is React's documented pattern
  // for resetting state when a value changes (and an effect here would be a
  // cascading render for no reason).
  const [drillIsOn, setDrillIsOn] = useState(clozeMode)
  if (drillIsOn !== clozeMode) {
    setDrillIsOn(clozeMode)
    setRevealedRow(null)
  }
  const tapLookupEnabled = useSettingsStore((s) => s.tapLookupEnabled)
  const [wordTap, setWordTap] = useState<StudyWordTap | null>(null)
  const study = wordTap && lines[wordTap.lineIndex]?.original === wordTap.original &&
    lines[wordTap.lineIndex]?.startTime === wordTap.startTime ? wordTap : null
  // Once the words change, undoing the edit must not resurrect an old popup.
  if (wordTap && !study) setWordTap(null)
  const focusedLine = study?.lineIndex ?? selectedLine ?? activeLine
  const [studySpace, setStudySpace] = useState<{ study: StudyWordTap; height: number } | null>(null)
  const reservedStudySpace = study && studySpace?.study === study ? studySpace.height : 0
  const displayRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<HTMLDivElement>(null)
  const loopActive = abLoop ? isABLoopActive(abLoop) : false

  // Keep the active line centered as playback advances. The first centering
  // (mount, e.g. returning from Edit mode) jumps instantly so the user isn't
  // watching a long smooth scroll from the top of the song.
  //
  // Following pauses the moment the user scrolls for themselves: re-centering on
  // every line change made it impossible to read back over a phrase you just
  // missed, because the next line begins two to four seconds later and snapped
  // the view away again. It resumes when the user asks (the jump control), when
  // they tap a line to seek, or on its own once the active line is back on
  // screen — never on a timer, which would yank the view mid-sentence.
  const hasCentered = useRef(false)
  const [followPaused, setFollowPaused] = useState(false)
  const swipe = useLyricSwipe(armingAB || study ? undefined : onStepLine && ((delta) => {
    setFollowPaused(false)
    onStepLine(delta)
  }))

  const centerActiveLine = useCallback((smooth: boolean) => {
    const el = activeRef.current
    if (!el) return
    // An explicit `behavior` beats CSS scroll-behavior, so the reduced-motion
    // preference has to be checked here — this scroll fires every few seconds
    // for the length of a song, which is the app's most motion-heavy moment.
    el.scrollIntoView({
      block: 'center',
      behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto',
    })
  }, [])

  const resumeFollowing = useCallback(() => {
    setFollowPaused(false)
    if (selectedLine != null) useLyricsStore.setState({ selectedLine: null })
    else centerActiveLine(true)
  }, [centerActiveLine, selectedLine])

  /** True when the active row is within the scroll viewport. */
  const activeLineOnScreen = useCallback(() => {
    const el = activeRef.current
    const box = containerRef.current
    if (!el || !box) return false
    const row = el.getBoundingClientRect()
    const view = box.getBoundingClientRect()
    return row.bottom > view.top && row.top < view.bottom
  }, [])

  useEffect(() => {
    if (!activeRef.current || followPaused) return
    centerActiveLine(hasCentered.current)
    hasCentered.current = true
  }, [focusedLine, followPaused, reservedStudySpace, centerActiveLine])

  // wheel/touchmove are unambiguous user intent; a plain `scroll` listener
  // cannot tell our own scrollIntoView apart from a finger.
  const pauseFollowing = useCallback(() => {
    if (activeLineOnScreen()) return
    setFollowPaused(true)
  }, [activeLineOnScreen])

  // Resume-only: scrolling back to where the song actually is means the user
  // wants to follow again. It never pauses, so the scroll events emitted by our
  // own smooth scrollIntoView can't strand the view mid-flight.
  const resumeIfBackOnScreen = useCallback(() => {
    if (followPaused && activeLineOnScreen()) setFollowPaused(false)
  }, [followPaused, activeLineOnScreen])

  if (lines.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center px-6 py-12">
        <div className="w-10 h-10 rounded-2xl bg-cinnabar-900 border border-cinnabar-800 flex items-center justify-center text-cinnabar-accent/50 text-lg mb-1">♪</div>
        <p className="text-white/40 text-sm font-medium">No lyrics loaded</p>
        <p className="text-white/25 text-xs text-pretty max-w-[14rem] leading-relaxed">Switch to Edit mode to add or import lyrics for this song.</p>
      </div>
    )
  }

  // Maps each row index to its position within a shared translationGroup, so
  // Line can render the translation once (on 'start') and bracket the rest.
  const groupRoleForIndex = new Array<'solo' | 'start' | 'member'>(lines.length)
  for (const range of groupRanges(lines)) {
    if (range.start === range.end) {
      groupRoleForIndex[range.start] = 'solo'
      continue
    }
    groupRoleForIndex[range.start] = 'start'
    for (let i = range.start + 1; i <= range.end; i++) groupRoleForIndex[i] = 'member'
  }

  // Structural-fact flags (Task 11): a hole in an otherwise-translated song, or
  // every translated row when the whole song's pairing method was 'mismatch'
  // (the fitter couldn't localize which row is wrong, so it can't localize the
  // flag either). Deliberately NOT driven by translationConfidence — measured
  // AUC 0.399 on exactly this population (rows that have a translation).
  const songHasTranslation = lines.some(hasVisibleTranslation)
  const flaggedForIndex = lines.map((line) => {
    const hole = songHasTranslation && !hasVisibleTranslation(line)
    return hole || translationMismatch
  })

  // Unplaced pasted lines, grouped by the row they were anchored after (Step
  // 0's lastTranslatedRowIndex), so the "N lines weren't placed" affordance
  // sits in context. -1 = no translated row yet — rendered before line 0.
  const unplacedByAfterIndex = new Map<number, { text: string; afterLineIndex: number }[]>()
  for (const u of unplacedTranslations ?? []) {
    const arr = unplacedByAfterIndex.get(u.afterLineIndex) ?? []
    arr.push(u)
    unplacedByAfterIndex.set(u.afterLineIndex, arr)
  }
  const leadingUnplaced = unplacedByAfterIndex.get(-1)

  return (
    <div ref={displayRef} className="relative flex-1 min-h-0 flex flex-col">
    {onStepLine && !armingAB && selectedLine == null && !study && !swipeHintDismissed && (
      <div className="md:hidden shrink-0 flex items-center pl-4 text-[11px] text-white/60">
        <p className="flex-1 text-center">Swipe left for next line · right for previous</p>
        <button type="button" onClick={dismissSwipeHint} aria-label="Hide swipe hint" className="min-h-11 min-w-11 flex items-center justify-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cinnabar-accent">
          <span aria-hidden="true" className="text-lg">×</span>
        </button>
      </div>
    )}
    {armingAB && (
      <p role="status" className="shrink-0 px-4 py-2 text-center text-xs text-cinnabar-accent bg-cinnabar-accent/10">
        Tap a lyric line to set {armingAB === 'a' ? 'loop start (A)' : 'loop end (B)'}.
      </p>
    )}
    <div
      ref={containerRef}
      role="region"
      aria-label="Lyrics"
      {...swipe}
      onWheel={pauseFollowing}
      onTouchMove={(e) => { swipe.onTouchMove(e); pauseFollowing() }}
      onScroll={resumeIfBackOnScreen}
      /* Breathing room scaled by VIEWPORT HEIGHT, not width. The old
         sm:/md:/lg: steps keyed off width, so a landscape phone (wide but
         short) took the desktop-sized 14vh — 50px top AND bottom of a 101px
         scroll region, i.e. zero usable height, with the one visible line
         clipped through its own kanji. The clamp keeps the padding decorative
         on short screens and unchanged on tall ones. */
      className="flex-1 min-h-0 overflow-y-auto px-4 py-[clamp(0.25rem,4dvh,1rem)] [@media(min-height:640px)]:py-[clamp(1rem,14dvh,7rem)] [@media(min-height:900px)]:py-[16dvh]"
      style={{ touchAction: 'pan-y pinch-zoom', scrollbarWidth: 'thin' }}
    >
      {leadingUnplaced && <UnplacedTranslationsNote entries={leadingUnplaced} />}
      {lines.map((line, i) => {
        const isActive = i === activeLine
        const loopHighlight = abLoop
          ? lyricLoopHighlight(
            line,
            i,
            lines,
            abLoop,
            loopActive,
            playlistActive,
            playlistEntries,
            playlistIndex,
          )
          : null
        const unplacedHere = unplacedByAfterIndex.get(i)
        return (
          <div key={i}>
            <Line
              line={line}
              lineIndex={i}
              isActive={isActive}
              isSelected={i === selectedLine}
              isStudied={i === study?.lineIndex}
              loopHighlight={loopHighlight}
              groupRole={groupRoleForIndex[i]}
              // Tapping a line seeks there, which IS a request to follow the song
              // again — so it clears a paused follow rather than leaving the user
              // staring at a jump chip they no longer need.
              onLineClick={(l) => { setFollowPaused(false); onLineClick(l) }}
              lineRef={i === focusedLine ? activeRef : undefined}
              armingAB={armingAB}
              // Lookup belongs to the current, selected, or held study line.
              // Other rows still navigate; loop arming and drills own their taps.
              onWordTap={tapLookupEnabled && (isActive || i === selectedLine || i === study?.lineIndex) && !armingAB && !clozeMode ? (tap) => {
                const canResume = onStudyStart?.() ?? false
                setFollowPaused(false)
                setWordTap({ ...tap, lineIndex: i, original: line.original, startTime: line.startTime, canResume: !!study?.canResume || canResume })
              } : undefined}
              cloze={clozeMode && isActive && hasClozeBlanks(line.tokens, clozeDifficulty)
                ? { difficulty: clozeDifficulty, revealed: isRevealed(i, line) }
                : undefined}
              onReveal={() => setRevealedRow({ index: i, original: line.original, startTime: line.startTime })}
              flagged={flaggedForIndex[i]}
              onFetchRepairCandidates={onFetchRepairCandidates}
              onChooseRepair={onChooseRepair}
            />
            {unplacedHere && <UnplacedTranslationsNote entries={unplacedHere} />}
          </div>
        )
      })}
      {study && (
        <WordLookupPopover
          token={study.token}
          anchorRect={study.rect}
          grammar={study.grammar}
          onClose={() => setWordTap(null)}
          onResume={study.canResume && onStudyResume ? () => { setWordTap(null); onStudyResume() } : undefined}
          onPanelRect={(rect) => {
            const view = displayRef.current?.getBoundingClientRect()
            const row = activeRef.current?.getBoundingClientRect()
            const height = rect && view && row ? Math.max(0, Math.min(view.bottom - rect.top + 8, view.height - row.height)) : 0
            setStudySpace((previous) => previous?.study === study && previous.height === height ? previous : { study, height })
          }}
        />
      )}
    </div>

    {/* The phone dictionary is fixed above the dock. Reserve its measured
        overlap so centering keeps the held lyric above, rather than behind it. */}
    {reservedStudySpace > 0 && <div aria-hidden="true" className="shrink-0" style={{ height: reservedStudySpace }} />}

    {(followPaused || selectedLine != null) && (
      <button
        type="button"
        onClick={resumeFollowing}
        // Centred with auto margins rather than -translate-x-1/2: the
        // progress-enter keyframes animate `transform`, which overrides the
        // translate utility and left the chip hanging off to the right.
        className="absolute inset-x-0 mx-auto w-fit bottom-3 z-20 min-h-11 px-4 rounded-full border border-cinnabar-accent/50 bg-cinnabar-950/90 backdrop-blur-sm text-cinnabar-accent text-xs font-medium shadow-lg shadow-black/30 touch-manipulation transition-colors duration-150 ease-out animate-[progress-enter_180ms_ease-out_both]"
      >
        {selectedLine != null && activeLine < 0 ? '↓ Return to playback' : '↓ Jump to current line'}
      </button>
    )}
    </div>
  )
}
