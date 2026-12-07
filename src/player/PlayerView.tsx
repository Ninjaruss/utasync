import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '../core/ui/Toast'
import { usePlayerStore } from './PlayerStore'
import { useLyricsStore } from '../lyrics/LyricsStore'
import { AudioEngine } from './AudioEngine'
import { LyricDisplay } from '../lyrics/LyricDisplay'
import { db } from '../core/db/schema'
import { YouTubePlayer, type YouTubePlayerHandle } from './YouTubePlayer'
import { youtubeErrorMessage, youtubeNeedsVisibleEmbed } from './youtubeEmbedPolicy'
import { resolveYouTubeVideoId } from '../sources/youtube'
import { ABLoopController } from './ABLoop'
import type { Song, TimedLine, Language, TimedTranscriptWord, SungPhrase, AlignmentLanguage } from '../core/types'
import { DragRetimeStrip } from './DragRetimeStrip'
import { OffsetAlignScreen } from './OffsetAlignScreen'
import { shiftLinesBy, offsetForLine } from './offsetAlign'
import { snapToOnset } from './onsetSnap'
import { retimeLoopFor, retimeLoopForEnd, needsWrap, type RetimeLoop } from './retimeLoop'
import { computePeaks, type Peaks } from './waveformPeaks'
import { Banner } from '../core/ui/Banner'
import { refitAroundAnchors, selectAnchorTargets, selectActiveAnchorTarget, type TimingAnchor } from '../lyrics/anchorRefit'
import { assessAlignmentTrust } from '../ai-pipeline/alignmentTrust'
import { computeLineMatchedSpans } from '../ai-pipeline/contentAligner'
import { sanitizeTranscript } from '../ai-pipeline/aligner'
import { enrichPhraseTokens } from '../lyrics/phraseEnrichment'
import { projectPhraseTokensToLines } from '../lyrics/phraseProjection'
import { repairPhraseTranslationOrder, remapPhraseTranslations } from '../lyrics/phraseNormalize'
import {
  refineAlignmentWithPhrases,
  sheetRowsForAlignment,
  applyRefinedAlignment,
  shouldRefineStoredAlignment,
  needsMixedRealign,
  transcriptWordsToAlignInput,
} from '../lyrics/phraseAlignment'
import { summarizePhraseChanges, applySungLayout, revertToSheetLayout } from '../lyrics/phraseLayout'
import {
  recoverGapsForStoredSong,
  shouldAutoRecoverGaps,
  countRecoverableHoles,
} from '../ai-pipeline/gapRecovery'
import { tokenizeJapanese } from '../language/japanese/tokenizer'
import { toRomaji, toFurigana } from '../language/japanese/phonetics'
import { detectGrammarPatterns } from '../language/japanese/grammar'
import { tokenizeEnglish } from '../language/english/tokenizer'
import { sentenceToIPA } from '../language/english/phonetics'
import { detectEnglishGrammar } from '../language/english/grammar'
import { TapSyncEditor } from './TapSyncEditor'
import { getDeviceTier, canUseVocalSeparation, canAutoAlign } from '../ai-pipeline/capability'
import { useSettingsStore } from '../settings/SettingsStore'
import { detectSheetLanguage } from '../ai-pipeline/whisperLanguage'
import { accurateRealignReason } from '../ai-pipeline/alignTimestampMode'
import { linesAreTimed, chooseAutoAlignment, type AlignMode } from './alignmentPolicy'
import { EditMode } from '../lyrics/EditMode'
import type { TranslationApplyMeta } from '../lyrics/SecondLanguagePanel'
import type { RepairCandidate } from '../lyrics/TranslationRepairPopover'
import { computeSyncState } from '../core/db/migrations'
import { hasVisibleTranslation } from '../lyrics/bilingual'
import { linesNeedEnrichment, linesNeedAlignment, lineNeedsAlignment, enrichmentMadeProgress, LYRICS_ENRICHMENT_VERSION } from '../lyrics/lyricsEnrichment'
import { describeReplaceLoss } from '../lyrics/replaceLyricsLoss'
import { retimeQuality } from '../lyrics/retimeQuality'
import { runWhenIdle, yieldToMainThread } from '../core/idle'
import { alignLinesTokens, countEmbedBatches } from '../ai-pipeline/wordAligner'
import { preloadGlossLexicon } from '../ai-pipeline/lyricGloss'
import { buildAlignJobs } from '../lyrics/lineAligner'
import { refitStaleTranslation, TRANSLATION_PAIRING_VERSION } from '../lyrics/translationRefit'
import { applyLineTextPatch } from '../lyrics/lineOps'
import { reconcileLinesReadingsAsync, reconcileLineReadingsAsync } from '../ai-pipeline/readingReconciler'
import { fixAdjacentTranslationOrder } from '../ai-pipeline/translationOrder'
import { LoadingOverlay } from '../core/ui/LoadingOverlay'
import { lineHasTiming, linePlaybackStart } from '../lyrics/lineTiming'
import { adjacentLyricLine } from '../lyrics/lineNavigation'
import { hasClozeBlanks } from '../cloze/ClozeEngine'
import { abPairError, abLoopPatchFromLineTap, isValidABPair } from './abLoopUtils'
import { exportAbLoopClip, exportAbLoopPlaylistClip, abLoopHasTimedLyrics, abLoopPlaylistHasTimedLyrics, getValidPlaylistExportSegments, lyricHintForAbLoop } from './abLoopExport'
import { createPlaylistEntry, shouldAdvancePlaylistAfterCycle, wrapPlaylistIndex } from './abLoopPlaylist'
import { useAbLoopPlaylistStore } from './abLoopPlaylistStore'
import { getAudioFile } from '../core/opfs/audio'
import { decodeAudioFileToMono } from '../core/audio/decodeToMono'
import { PlayerControls } from './PlayerControls'
import { DisplayMenu } from './DisplayMenu'
import { YouTubePlaybackPanel } from './YouTubePlaybackPanel'
import { LyricsImportPanel } from '../lyrics/LyricsImportPanel'
import { attachAudioToSong } from '../sources/audioIngest'
import { resolveCoverArt } from '../sources/coverArt'
import { inferSourceLanguage } from '../sources/lyricsResolver'
import { WordColorProgressBanner } from './WordColorProgressBanner'
import { PlayEditToggle } from './PlayEditToggle'
import { ConfirmDialog } from '../core/ui/ConfirmDialog'
import { useConfirmedClose } from '../core/ui/useConfirmedClose'
import { Overlay } from '../core/ui/Overlay'
import { displayToolbarRow } from '../core/ui/toolbarClasses'

const AutoAlignFlow = lazy(() => import('../ai-pipeline/AutoAlignFlow'))

/** Lines tokenized per slice so kuromoji work does not monopolize the main thread. */
const ENRICH_LINES_BATCH = 4
/** Pause between word-alignment chunks (ms). */
const ALIGN_CHUNK_YIELD_MS = 48

async function enrichLines(
  lines: TimedLine[],
  sourceLanguage: Language,
  transcriptWords?: TimedTranscriptWord[],
): Promise<TimedLine[]> {
  const enriched: TimedLine[] = []
  for (let i = 0; i < lines.length; i += ENRICH_LINES_BATCH) {
    const batch = lines.slice(i, i + ENRICH_LINES_BATCH)
    const batchResult = await Promise.all(batch.map(async (line): Promise<TimedLine> => {
      try {
        if (sourceLanguage === 'ja') {
          const [tokens, reading, furigana] = await Promise.all([
            tokenizeJapanese(line.original),
            toRomaji(line.original),
            toFurigana(line.original),
          ])
          const grammarAnnotations = detectGrammarPatterns(line.original, tokens)
          let withTokens: TimedLine = { ...line, tokens, reading, furigana, grammarAnnotations }
          if (transcriptWords?.length) {
            withTokens = await reconcileLineReadingsAsync(withTokens, transcriptWords)
          }
          return withTokens
        } else {
          const tokens = await tokenizeEnglish(line.original)
          const reading = await sentenceToIPA(line.original)
          const grammarAnnotations = detectEnglishGrammar(line.original)
          return { ...line, tokens, reading, grammarAnnotations }
        }
      } catch {
        return line
      }
    }))
    enriched.push(...batchResult)
    if (i + ENRICH_LINES_BATCH < lines.length) await yieldToMainThread(16)
  }
  return enriched
}

/**
 * Phase 2/2.3: enrich on the canonical sung phrases (which see the correct
 * transcript window and sung unit even when the paste split a sung breath across
 * rows) — tokenize, reconcile readings, then word-pair align per phrase — and
 * project the results back onto the display rows. Word-pair `alignmentIndices` are
 * re-expressed in each row's own translation space; cross-row links (EN on an
 * adjacent row) are dropped under the default sheet layout. Grammar is recomputed
 * from the projected tokens so indices stay valid. Passthrough rows resolve
 * identically to the line path; only merged/split rows change.
 */
async function enrichLinesViaPhrases(
  lines: TimedLine[],
  phrases: SungPhrase[],
  transcriptWords: TimedTranscriptWord[],
  onAlignProgress?: (done: number, total: number) => void,
): Promise<TimedLine[]> {
  const tokenized = await enrichPhraseTokens(phrases, transcriptWords, {
    tokenizePhrase: tokenizeJapanese,
    reconcilePhraseReadings: async (phrase, words) =>
      (await reconcileLineReadingsAsync(phrase, words)).tokens ?? [],
  })
  // With tokens now present, the re-pair detector can correct adjacent phrases
  // whose EN clauses were front-loaded onto the wrong sung unit.
  let enrichedPhrases = repairPhraseTranslationOrder(tokenized)

  // Word-pair the sung phrases with the same batched embedder as the line path,
  // so each clause aligns within its own scope (the split-row win). Degrades to
  // no coloring on embedder failure without losing the readings above.
  if (canRunWordAlignment() && wantsWordPairColoring()) {
    try {
      const aligned = await enrichAlignment(enrichedPhrases as TimedLine[], onAlignProgress)
      enrichedPhrases = enrichedPhrases.map((p, i) => ({ ...p, tokens: aligned[i].tokens }))
    } catch {
      /* word coloring unavailable; keep readings */
    }
  }

  const projected = projectPhraseTokensToLines(lines, enrichedPhrases)
  return projected.map((line) =>
    line.tokens?.length
      ? { ...line, grammarAnnotations: detectGrammarPatterns(line.original, line.tokens) }
      : line,
  )
}

/** Max texts per embed call — limits peak WebGPU / WASM memory per batch. */
const LITE_EMBED_BATCH_TEXTS = 64
const FULL_EMBED_BATCH_TEXTS = 96
/** Lines processed per chunk so the UI can breathe between batches. */
const LITE_ALIGN_LINES_PER_CHUNK = 4
const FULL_ALIGN_LINES_PER_CHUNK = 8

/**
 * Computes word-pair alignment for lines that have both tokens and a visible
 * translation, gated to non-manual device tiers (the embedding model can't
 * run on devices without WebGPU, same constraint as Auto-Align). Failures
 * (model load/run errors) degrade silently to no coloring rather than
 * blocking the rest of the song from displaying.
 * Batches embedding across lines (one or few round-trips per song).
 */
async function enrichAlignment(
  lines: TimedLine[],
  onProgress?: (done: number, total: number) => void,
): Promise<TimedLine[]> {
  if (getDeviceTier() === 'manual') return lines
  const indices = lines.map((line, i) => (lineNeedsAlignment(line) ? i : -1)).filter((i) => i >= 0)
  if (indices.length === 0) return lines

  try {
    const { embedTexts } = await import('../ai-pipeline/textEmbedder')

    const tier = getDeviceTier()
    const linesPerChunk = tier === 'lite' ? LITE_ALIGN_LINES_PER_CHUNK : FULL_ALIGN_LINES_PER_CHUNK
    const maxTextsPerBatch = tier === 'lite' ? LITE_EMBED_BATCH_TEXTS : FULL_EMBED_BATCH_TEXTS
    const updated = [...lines]
    const totalLines = indices.length

    let totalEmbedBatches = 0
    for (let chunkStart = 0; chunkStart < indices.length; chunkStart += linesPerChunk) {
      const overlapStart = chunkStart > 0 ? chunkStart - 1 : chunkStart
      const chunkEnd = Math.min(chunkStart + linesPerChunk, indices.length)
      const chunkIndices = indices.slice(overlapStart, chunkEnd)
      const jobs = buildAlignJobs(lines, chunkIndices)
      totalEmbedBatches += countEmbedBatches(jobs, maxTextsPerBatch)
    }

    const useEmbedBatchProgress = totalEmbedBatches > 1
    let lineChunksDone = 0
    let embedBatchesDone = 0
    onProgress?.(0, useEmbedBatchProgress ? totalEmbedBatches : totalLines)

    for (let start = 0; start < indices.length; start += linesPerChunk) {
      const overlapStart = start > 0 ? start - 1 : start
      const chunkEnd = Math.min(start + linesPerChunk, indices.length)
      const chunkIndices = indices.slice(overlapStart, chunkEnd)
      const jobs = buildAlignJobs(lines, chunkIndices)
      const embedWithProgress = (texts: string[]) =>
        embedTexts(texts, !useEmbedBatchProgress ? {
          onProgress: (done, total) => onProgress?.(done, total),
        } : undefined)
      const aligned = await alignLinesTokens(jobs, embedWithProgress, {
        maxTextsPerBatch,
        onBatchProgress: useEmbedBatchProgress
          ? () => {
              embedBatchesDone++
              onProgress?.(embedBatchesDone, totalEmbedBatches)
            }
          : undefined,
      })
      chunkIndices.forEach((lineIndex, j) => {
        updated[lineIndex] = { ...updated[lineIndex], tokens: aligned[j] }
      })
      if (!useEmbedBatchProgress) {
        lineChunksDone += chunkEnd - start
        onProgress?.(lineChunksDone, totalLines)
      }
      if (tier === 'lite' && start + linesPerChunk < indices.length) {
        await yieldToMainThread(ALIGN_CHUNK_YIELD_MS)
      } else if (start + linesPerChunk < indices.length) {
        await yieldToMainThread(24)
      }
    }
    return updated
  } catch (e) {
    console.warn('word alignment failed', e)
    throw e
  }
}

interface Props {
  songId: string
  onBack: () => void
  onSettings?: () => void
  /** When true (fresh add-song), auto-align untimed lyrics once on open. */
  autoAlignOnOpen?: boolean
}

const SEEK_STEP_SEC = 5

function wantsWordPairColoring(): boolean {
  const { showTranslation, lyricsLayout } = useLyricsStore.getState()
  return showTranslation || lyricsLayout === 'sideBySide'
}

function canRunWordAlignment(): boolean {
  return getDeviceTier() !== 'manual'
}

/** Anything that owns its own keystrokes: a text field, a real control, or the
 * inside of an open dialog. The player's shortcuts live on `window`, so without
 * this they hijack every key on the page — Space on a focused button toggled
 * playback instead of pressing the button, and arrows inside a sheet seeked the
 * song. Lyric rows are plain divs and match nothing here, so clicking a lyric
 * and pressing Space still works. */
const KEYSTROKE_OWNER = [
  'button', 'a[href]', 'input', 'textarea', 'select',
  '[role="switch"]', '[role="slider"]', '[role="button"]',
  '[role="dialog"]', '[role="alertdialog"]', '[role="menu"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || !!target.closest(KEYSTROKE_OWNER)
}

export function PlayerView({ songId, onBack, onSettings, autoAlignOnOpen = false }: Props) {
  const toast = useToast()
  const engineRef = useRef<AudioEngine | null>(null)
  if (engineRef.current === null) engineRef.current = new AudioEngine()
  const engine = engineRef.current
  const abLoopControllerRef = useRef<ABLoopController | null>(null)
  // seek() has to be able to end the loop, but endRetimeLoop is defined after it
  // (it calls seek). Same indirection the file already uses for seekRef.
  const endRetimeLoopRef = useRef<() => void>(() => {})
  // Refs, not state: the loop restarts on every drag step (measured as the
  // preferred feel), so putting the window in state would re-render the whole
  // view on each 0.05s move for something only the position effect reads.
  const retimeLoopRef = useRef<RetimeLoop | null>(null)
  // Whether the song was paused when re-timing began, so finishing can put it
  // back rather than leaving it running.
  const retimeWasPausedRef = useRef(false)
  // Tagged with the song they describe. PlayerView is REUSED across songs — App
  // swaps the songId prop rather than remounting — so untagged peaks would follow
  // the user to the next track and draw a confident picture of audio that is not
  // playing. Same hazard the stored vocal-activity signal has, same answer.
  const [wavePeaks, setWavePeaks] = useState<{ songId: string; peaks: Peaks } | null>(null)
  const [waveFailedFor, setWaveFailedFor] = useState<string | null>(null)
  // Which song we have already kicked a decode off for. A ref, not state, so the
  // effect below never setStates synchronously (which would cascade renders).
  const waveRequestedForRef = useRef<string | null>(null)
  /** Song id the post-add alignment route has already fired for. See the effect. */
  const autoAlignRoutedForRef = useRef<string | null>(null)
  const ytRef = useRef<YouTubePlayerHandle>(null)
  // Tracks whether timestamp-scrubbing started playback, so onScrubEnd only
  // stops audio it itself started (leaves pre-existing playback alone).
  const scrubStartedPlayRef = useRef(false)
  const { playbackState, position, duration, speed, volume, abLoop, armingAB, currentSongId, setPlaybackState, setPosition, setDuration, setSpeed, setVolume, setABLoop, armAB, setCurrentSong } = usePlayerStore()
  const { lines, syncPosition, setLines, furiganaMode, showTranslation, lyricsLayout, setFuriganaMode, setShowTranslation, setLyricsLayout, clozeMode, clozeDifficulty, setClozeMode, setClozeDifficulty } = useLyricsStore()
  const [song, setSong] = useState<Song | null>(null)
  const activeLine = useLyricsStore((s) => s.activeLine)
  const [alignMode, setAlignMode] = useState<AlignMode | null>(null)
  const [accurateReadingsDismissed, setAccurateReadingsDismissed] = useState(false)
  const [mode, setMode] = useState<'play' | 'edit'>('play')
  const [lyricsLoading, setLyricsLoading] = useState<{ message: string; detail?: string } | null>(null)
  const [wordColorProgress, setWordColorProgress] = useState<{ done: number; total: number } | null>(null)
  const [abExporting, setAbExporting] = useState(false)
  const [abExportKind, setAbExportKind] = useState<'loop' | 'playlist' | null>(null)
  const [abExportError, setAbExportError] = useState('')
  const [abExportIncludeSrt, setAbExportIncludeSrt] = useState(false)
  const [attachingAudio, setAttachingAudio] = useState(false)
  const [attachAudioError, setAttachAudioError] = useState('')
  const [localAudioLoadFailed, setLocalAudioLoadFailed] = useState(false)
  const [showLyricsReimport, setShowLyricsReimport] = useState(false)
  const [pendingReplace, setPendingReplace] = useState<{ imported: TimedLine[]; loss: string } | null>(null)
  const [songMissing, setSongMissing] = useState(false)
  const [phrasingBusy, setPhrasingBusy] = useState(false)
  const [recoveringGaps, setRecoveringGaps] = useState(false)
  const [recoverGapsStatus, setRecoverGapsStatus] = useState<string | null>(null)
  // Gap recovery re-transcribes on the same isolated vocal stem the fresh align
  // uses, when the device supports it and the user hasn't turned isolation off
  // (null = default-on). recoverGapsForStoredSong still verifies the model + guards
  // the stem, so this is a cheap intent flag.
  const vocalSeparationEnabled = useSettingsStore((s) => s.vocalSeparationEnabled)
  const gapRecoveryIsolatesVocals =
    canUseVocalSeparation(getDeviceTier()) && (vocalSeparationEnabled ?? true)
  const {
    setBusy: setLyricsReimportBusy,
    confirming: confirmLyricsReimportClose,
    requestClose: requestLyricsReimportClose,
    confirm: confirmLyricsReimportCloseNow,
    cancel: cancelLyricsReimportClose,
  } = useConfirmedClose(() => setShowLyricsReimport(false))
  const seekRef = useRef<(time: number, opts?: { fromRetime?: boolean }) => void>(() => {})
  const enrichmentJobRef = useRef(0)
  const wordColorJobRef = useRef(0)
  const playlistCyclesRef = useRef(0)
  const onLoopCycleRef = useRef<() => void>(() => {})
  const {
    playlists,
    playlistActive,
    playlistIndex,
    playlistRepeatCount,
    addEntry,
    removeEntry,
    renameEntry,
    moveEntry,
    clearPlaylist,
    setPlaylistActive,
    setPlaylistIndex,
    setPlaylistRepeatCount,
    resetSession,
  } = useAbLoopPlaylistStore()
  const playlistEntries = playlists[songId] ?? []
  const speedPct = Math.round(speed * 100)
  const volumePct = Math.round(volume * 100)

  const runWordColoring = async (lines: TimedLine[]) => {
    const ordered = fixAdjacentTranslationOrder(lines)
    const total = ordered.filter(lineNeedsAlignment).length
    if (total === 0 || !canRunWordAlignment()) return ordered
    const jobId = ++wordColorJobRef.current
    setWordColorProgress({ done: 0, total })
    try {
      const result = await enrichAlignment(ordered, (done, t) => {
        if (wordColorJobRef.current === jobId) setWordColorProgress({ done, total: t })
      })
      return wordColorJobRef.current === jobId ? result : ordered
    } catch {
      toast('Word coloring unavailable — embedding model could not load', 'warning')
      return ordered
    } finally {
      if (wordColorJobRef.current === jobId) setWordColorProgress(null)
    }
  }

  const runLyricsEnrichment = async (
    lines: TimedLine[],
    sourceLanguage: Language,
    enrichmentVersion?: number,
    transcriptWords?: TimedTranscriptWord[],
    phrases?: SungPhrase[],
  ) => {
    let enriched = lines
    if (linesNeedEnrichment(lines, enrichmentVersion)) {
      setLyricsLoading({ message: 'Normalizing lyrics…', detail: 'Tokenizing and adding readings' })
      try {
        enriched = await enrichLines(lines, sourceLanguage, transcriptWords)
      } finally {
        setLyricsLoading(null)
      }
    } else if (transcriptWords?.length && sourceLanguage === 'ja') {
      enriched = await reconcileLinesReadingsAsync(lines, transcriptWords)
    }
    // Phase 2: prefer phrase-level reconciliation when a canonical phrase layer
    // exists; falls back silently to the line-based readings above on any error.
    if (phrases?.length && transcriptWords?.length && sourceLanguage === 'ja') {
      const jobId = ++wordColorJobRef.current
      try {
        enriched = await enrichLinesViaPhrases(enriched, phrases, transcriptWords, (done, total) => {
          if (wordColorJobRef.current === jobId) setWordColorProgress({ done, total })
        })
      } catch {
        /* keep line-based enrichment */
      } finally {
        if (wordColorJobRef.current === jobId) setWordColorProgress(null)
      }
    }
    return runWordColoring(enriched)
  }

  const runAlignmentOnly = async (lines: TimedLine[]) => runWordColoring(lines)

  const persistEnrichedLines = async (base: Song, enriched: TimedLine[], updateUi: boolean) => {
    const updated: Song = {
      ...base,
      lyrics: { ...base.lyrics, lines: enriched, enrichmentVersion: LYRICS_ENRICHMENT_VERSION },
    }
    await db.songs.put(updated)
    if (updateUi) {
      setSong(updated)
      setLines(enriched)
      syncPosition(usePlayerStore.getState().position)
    }
  }

  const deferBackgroundEnrichment = (base: Song, linesToProcess: TimedLine[], isCancelled: () => boolean) => {
    if (!canRunWordAlignment() || !linesAreTimed(linesToProcess) || !wantsWordPairColoring()) return () => {}
    const needsEnrich = linesNeedEnrichment(linesToProcess, base.lyrics.enrichmentVersion)
    const needsAlign = linesNeedAlignment(linesToProcess, base.lyrics.enrichmentVersion)
    if (!needsEnrich && !needsAlign) return () => {}

    const jobId = ++enrichmentJobRef.current
    return runWhenIdle(() => {
      if (isCancelled() || enrichmentJobRef.current !== jobId) return
      const persistIfProgress = (enriched: TimedLine[]) => {
        if (
          !isCancelled()
          && enrichmentJobRef.current === jobId
          && enrichmentMadeProgress(linesToProcess, enriched, base.lyrics.enrichmentVersion)
        ) {
          void persistEnrichedLines(base, enriched, true)
        }
      }
      if (needsEnrich) {
        runLyricsEnrichment(
          linesToProcess,
          base.lyrics.sourceLanguage,
          base.lyrics.enrichmentVersion,
          base.lyrics.transcriptWords,
          base.lyrics.phrases,
        )
          .then(persistIfProgress)
      } else {
        runAlignmentOnly(linesToProcess).then(persistIfProgress)
      }
    }, 6000)
  }

  useEffect(() => {
    let cancelled = false
    let cancelIdle = () => {}
    enrichmentJobRef.current++
    db.songs.get(songId).then(async (s) => {
      if (cancelled) return
      // A bookmarked or shared link to a song that has since been deleted used
      // to render an empty player: no lyrics, dead controls, no explanation.
      if (!s) {
        setSongMissing(true)
        return
      }
      let loaded = s
      if (shouldRefineStoredAlignment(s.lyrics)) {
        try {
          const sheetRows = sheetRowsForAlignment(s.lyrics)
          const refined = refineAlignmentWithPhrases(
            sheetRows,
            transcriptWordsToAlignInput(s.lyrics.transcriptWords),
            detectSheetLanguage(
              sheetRows.map((r) => r.original || r.translation),
              s.lyrics.sourceLanguage,
            ),
            s.lyrics,
          )
          if (refined.phrases.length && !cancelled) {
            loaded = { ...s, lyrics: applyRefinedAlignment(s.lyrics, refined) }
            await db.songs.put(loaded)
          }
        } catch {
          /* leave alignment as-is; playback still works */
        }
      }
      // The refinement above awaits a Dexie write, and the last `cancelled`
      // check was before it. A superseded load resuming here would overwrite the
      // current song's state with the previous one's — and force Play mode,
      // ejecting a user who had since switched to Edit.
      if (cancelled) return

      setSong(loaded)
      useLyricsStore.setState({ selectedLine: null })
      setLines(loaded.lyrics.lines)
      setLocalAudioLoadFailed(false)
      // Opening a different song starts from the top; reopening the same song
      // (e.g. after a trip to Settings) resumes the persisted position.
      const store = usePlayerStore.getState()
      const isNewSong = store.currentSongId !== songId
      // Only a genuinely new song lands in Play mode. Re-running this effect for
      // the song already open — a refresh, a return from Settings — used to
      // throw the user out of Edit mode mid-edit for no reason they could see.
      if (isNewSong) setMode('play')
      if (isNewSong) setCurrentSong(songId) // resets position to 0
      const resumeAt = isNewSong ? 0 : store.position
      // Load locally-stored audio into the engine so playback works for
      // non-YouTube sources. Without this, play() is a no-op. Keep the fetched
      // File so gap recovery below can reuse it (no second OPFS read).
      let audioFile: File | null = null
      if (s.audioStoredPath) {
        try {
          audioFile = await getAudioFile(s.id)
          const loadVolume = usePlayerStore.getState().volume
          await engine.load(audioFile, loadVolume)
          if (!cancelled) {
            setDuration(Math.max(engine.duration, 0))
            engine.setVolume(usePlayerStore.getState().volume)
            if (resumeAt > 0) {
              engine.seek(resumeAt)
              setPosition(resumeAt)
              syncPosition(resumeAt)
            }
          }
        } catch {
          if (!cancelled) setLocalAudioLoadFailed(true)
        }
      }
      const willAutoAlign = autoAlignOnOpen
        && chooseAutoAlignment(!!s.audioStoredPath, s.lyrics.lines, getDeviceTier(), true, s.lyrics.alignmentMode) !== null
      if (!willAutoAlign) {
        // Auto gap recovery (round 9, R9-2), once per song: re-transcribe garbled
        // gaps of an already-stored song. Independent of the version-gated
        // re-refine above (that never re-transcribes). accept-if-better makes it
        // safe on any song (mixed included); gapRecoveryVersion is stamped even
        // when nothing is filled, so Whisper isn't re-loaded on every open.
        if (!cancelled && shouldAutoRecoverGaps(loaded.lyrics, { willAutoAlign, hasAudio: !!s.audioStoredPath })) {
          // Flip the busy flag SYNCHRONOUSLY (before the decode/model-load await) so
          // the manual "Recover N sections" button — which guards on recoveringGaps —
          // can't fire a second concurrent recovery during this window (duplicate
          // decode + racing db.put). onProgress only fires after the model loads.
          setRecoveringGaps(true)
          setRecoverGapsStatus('Recovering…')
          try {
            const result = await recoverGapsForStoredSong({
              lyrics: loaded.lyrics,
              songId: s.id,
              audioFile: audioFile ?? undefined,
              isCancelled: () => cancelled,
              onProgress: (n) => {
                if (!cancelled) {
                  setRecoverGapsStatus(n > 0 ? `Recovering ${n} section${n === 1 ? '' : 's'}…` : 'Recovering…')
                }
              },
              isolateVocals: gapRecoveryIsolatesVocals,
              onSeparating: () => { if (!cancelled) setRecoverGapsStatus('Isolating vocals…') },
              highAccuracy: false,
              timestampMode: 'segment',
            })
            if (result && !cancelled) {
              // Same re-fit as the manual "Recover gaps" path (Task 12): this
              // auto-once pass can fill/retime holes relative to whatever a
              // stored translation was fitted against.
              const refittedLyrics = await refitStaleTranslation(loaded.lyrics.lines, result.lyrics, {
                title: loaded.title,
                artist: loaded.artist,
              })
              loaded = { ...loaded, lyrics: refittedLyrics }
              await db.songs.put(loaded)
              if (!cancelled) {
                setSong(loaded)
                setLines(loaded.lyrics.lines)
              }
            }
          } catch {
            /* leave alignment as-is; playback still works */
          } finally {
            if (!cancelled) {
              setRecoveringGaps(false)
              setRecoverGapsStatus(null)
            }
          }
        }
        if (!cancelled) cancelIdle = deferBackgroundEnrichment(loaded, loaded.lyrics.lines, () => cancelled)
      }
    })
    return () => {
      cancelled = true
      enrichmentJobRef.current++
      cancelIdle()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songId])

  // Learn the track length from playback and keep it. YouTube songs have no
  // duration until the iframe reports one, and songs added before durationSec
  // existed have none either — but LRCLIB matching leans on it heavily (it is
  // the main thing telling two masters of the same song apart), so the first
  // real value is worth storing.
  //
  // Never overwrite: a duration parsed from file metadata is exact, and a
  // polled one is not. Absent-only keeps the better value.
  //
  // Reads the STORE's duration, not engine.duration. engine.load() only runs
  // for songs with stored audio (see the load effect above), so on a
  // YouTube-only song engine.duration is permanently 0 — and YouTube is the
  // case this exists for. YouTubePlayer pushes its polled length straight to
  // the store, so the store is the one source both providers feed.
  //
  // currentSongId guards against reading a length belonging to a different
  // song: setCurrentSong resets duration to 0 on a song change, but the guard
  // makes that ordering explicit rather than assumed.
  useEffect(() => {
    if (!song || song.durationSec != null) return
    if (currentSongId !== song.id) return
    if (!Number.isFinite(duration) || duration <= 0) return
    const updated: Song = { ...song, durationSec: duration }
    void db.songs.put(updated).then(() => setSong(updated))
  }, [song, duration, currentSongId])

  useEffect(() => {
    if (canRunWordAlignment()) {
      preloadGlossLexicon()
      // Dynamic so the embedder (and its transformers dependency chain) stays
      // out of the main chunk; every other call site already imports it lazily.
      void import('../ai-pipeline/textEmbedder').then(({ preloadEmbedder }) => preloadEmbedder())
    }
  }, [])

  useEffect(() => {
    resetSession()
    playlistCyclesRef.current = 0
  }, [songId, resetSession])

  useEffect(() => {
    if (!song || !canRunWordAlignment() || !wantsWordPairColoring() || !linesNeedAlignment(lines, song.lyrics.enrichmentVersion)) return
    const cancel = deferBackgroundEnrichment(song, lines, () => false)
    return cancel
  // Intentionally omit `lines` — pairing/edit handlers run alignment directly; this
  // effect only re-queues when translation display toggles or the song changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTranslation, lyricsLayout, song?.id])

  useEffect(() => {
    const e = engine
    e.onTimeUpdate((pos) => {
      setPosition(pos)
      syncPosition(pos)
    })
    e.onEnd(() => setPlaybackState('idle'))

    abLoopControllerRef.current = new ABLoopController(
      (t) => seekRef.current(t),
      () => usePlayerStore.getState().abLoop,
      () => usePlayerStore.getState().position,
      () => onLoopCycleRef.current(),
    )

    return () => {
      e.destroy()
      abLoopControllerRef.current?.destroy()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // The re-timing loop takes precedence while it is up, but must not disturb the
    // user's A/B points — placing those is real work, and they have to survive a
    // line correction. So this wraps and returns rather than clearing anything.
    const loop = retimeLoopRef.current
    if (loop) {
      // fromRetime is essential: without it the loop's own wrap would release the
      // latch and tear the loop down on its very first cycle.
      if (needsWrap(loop, position)) seekRef.current(loop.startSec, { fromRetime: true })
      else abLoopControllerRef.current?.syncPosition(position)
      return
    }
    abLoopControllerRef.current?.tick()
  }, [position])

  const ytVideoId = song ? resolveYouTubeVideoId(song) : null
  const hasStoredAudio = !!song?.audioStoredPath
  const localAudioPlayable = hasStoredAudio && !localAudioLoadFailed
  const isYouTube = !!ytVideoId && !localAudioPlayable
  const canPlayback = isYouTube || localAudioPlayable
  // Tap-to-anchor: the few rows the aligner was least sure of. When one of them is
  // the active line in Play mode, offer a one-tap pin — the tap becomes ground
  // truth for that line and refitAroundAnchors re-fits LOCALLY around it (confident
  // lines outside the pinned span are never shifted).
  // The truth-free verdict, computed from the STORED transcript — no re-transcription, no
  // model, no audio. Used only to widen the drag strip's candidate set (see below): it is
  // saturated at song level and must not drive a song-level alert, which is measured in
  // ledger L20, but at line level it separates cleanly (verified p90 1.91s vs unverified
  // 8.74s, L14) and it catches lines the per-line labels vouch for wrongly.
  const verdictFlaggedLines = useMemo(() => {
    const words = song?.lyrics.transcriptWords
    const lines = song?.lyrics.lines
    if (!words?.length || !lines?.length) return []
    const text = lines.map((l) => l.original || l.translation)
    const trust = assessAlignmentTrust({
      lines,
      spans: computeLineMatchedSpans(text, sanitizeTranscript([...words])),
      words: sanitizeTranscript([...words]),
      quality: song?.lyrics.lineAlignmentQuality,
    })
    return trust.repairableLineIndices
  }, [song])

  const anchorTargets =
    song?.lyrics.alignmentMode === 'auto'
      ? selectAnchorTargets(song.lyrics.lines, song.lyrics.lineAlignmentQuality, {
          // Lines the verdict distrusts are admitted even when the labels call them 'good',
          // ranked after every labelled line so the existing order is unchanged.
          verdictFlagged: verdictFlaggedLines,
          // An anchor normally retires a line. Not when the user was clamped by
          // the edge of the drag window: that commit deliberately left the line
          // flagged, and suppressing it here would strand it one anchor short of
          // truth with no way back. Each pass re-centres on the new start, so
          // walking a badly-placed line converges rather than looping.
          alreadyAnchored: (song.lyrics.timingAnchors ?? [])
            .map((a) => a.lineIndex)
            .filter((i) => song.lyrics.lineAlignmentQuality?.[i] === 'good'),
        })
      : []
  // Latched rather than an exact match on the active line: see
  // selectActiveAnchorTarget — a flagged line's stored timing is wrong, so the
  // real vocal lands after the app has already moved on.
  const anchorTargetSuggested =
    mode === 'play' ? selectActiveAnchorTarget(activeLine, anchorTargets) : null
  // Once the user starts adjusting a line, that line stays the target until they
  // commit or leave Play mode. Without this latch the control destroys itself:
  // dragging seeks for live feedback, seeking recomputes activeLine, and the
  // recomputed target no longer matches — so the strip unmounts mid-drag.
  const [retimingLine, setRetimingLine] = useState<number | null>(null)
  const anchorTargetActive = mode === 'play' ? (retimingLine ?? anchorTargetSuggested) : null
  // Hiding the strip is not the same as stopping what it started. The mode gate and
  // the latch can both drop the target out from under a running loop — switching to
  // Edit, or committing — and a loop still wrapping the playhead with nothing on
  // screen to explain it would fight every seek the user made afterwards.
  useEffect(() => {
    if (anchorTargetActive === null) endRetimeLoopRef.current()
  }, [anchorTargetActive])

  // Restore the whole song to a pre-tap snapshot (undo for the instantly-persisted
  // tap-anchor). Reverts the anchor, the refit, and the cleared uncertainty flag.
  const restoreSong = async (snapshot: Song) => {
    setLines(snapshot.lyrics.lines)
    setSong(snapshot)
    await db.songs.put(snapshot)
  }
  const handleTapAnchor = async (lineIndex: number, time: number, opts?: { clamped?: boolean }) => {
    if (!song) return
    const prevSong = song
    // Snap on commit, never during the drag — mid-drag it would fight the finger.
    // Skipped for a clamped commit: that is the user running out of slider, not a
    // considered choice, and snapping it would dress a known-wrong time up as a
    // precise one. With no stored signal (YouTube, isolation off, rejected stem)
    // snapToOnset returns the chosen time untouched.
    const snap = opts?.clamped
      ? { timeSec: time, snapped: false }
      : snapToOnset(song.lyrics.vocalActivity, time)
    const anchorTime = snap.timeSec
    const anchors: TimingAnchor[] = [
      ...(song.lyrics.timingAnchors ?? []).filter((a) => a.lineIndex !== lineIndex),
      { lineIndex, time: anchorTime, source: 'user' },
    ]
    const newLines = refitAroundAnchors(
      song.lyrics.lines,
      anchors,
      song.lyrics.sourceLanguage as AlignmentLanguage,
      { quality: song.lyrics.lineAlignmentQuality },
    )
    // A time the user settled on IS ground truth for this row — clear its
    // uncertainty flag so it drops out of the remaining targets. A CLAMPED one is
    // not: they ran out of slider before they found the spot. Marking that 'good'
    // is precisely how wrong timing used to get locked in and never revisited, so
    // the flag stays and the line is offered again, re-centred on its new start.
    const quality = song.lyrics.lineAlignmentQuality ? [...song.lyrics.lineAlignmentQuality] : undefined
    if (quality && !opts?.clamped) quality[lineIndex] = 'good'
    const lyrics = {
      ...song.lyrics,
      lines: newLines,
      timingAnchors: anchors,
      ...(quality ? { lineAlignmentQuality: quality } : {}),
    }
    const updated: Song = { ...song, lyrics, syncState: computeSyncState({ ...song, lyrics }) }
    setLines(newLines)
    setSong(updated)
    await db.songs.put(updated)
    // Say when the time moved. Silently adjusting the user's explicit choice is
    // worse than not adjusting it — they need to know why the line sits where it
    // does, and Undo has to mean something they can reason about.
    const message = opts?.clamped
      ? `Line ${lineIndex + 1} moved as far as the slider reaches — adjust again`
      : snap.snapped
        ? `Line ${lineIndex + 1} snapped to vocal onset`
        : `Line ${lineIndex + 1} re-timed`
    toast(message, 'info', { label: 'Undo', onClick: () => void restoreSong(prevSong) })
  }
  // Decode for the waveform only when the strip is actually offered — an ordinary
  // listen must not pay a decode it will never look at. Once per song; local audio
  // only, since YouTube exposes no PCM.
  useEffect(() => {
    const id = song?.id
    // The offset screen is a THIRD place the strip is offered, and it was missing
    // from this gate — so "Line up the first line" sat on "Reading the audio…"
    // forever, because nothing ever started the read it was waiting for.
    if ((anchorTargetActive === null && mode !== 'edit' && alignMode !== 'offset') || !id) return
    if (waveRequestedForRef.current === id) return
    if (!song?.audioStoredPath || isYouTube) return
    waveRequestedForRef.current = id
    let cancelled = false
    void (async () => {
      try {
        const file = await getAudioFile(id)
        const { data, sampleRate } = await decodeAudioFileToMono(file)
        if (!cancelled) setWavePeaks({ songId: id, peaks: computePeaks(data, sampleRate) })
      } catch {
        // A waveform is an assist. Losing it must never break re-timing, which
        // works from the slider and the audio alone.
        if (!cancelled) setWaveFailedFor(id)
      }
    })()
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorTargetActive, mode, alignMode, song?.id, isYouTube])
  // Derived rather than stored, so nothing has to be written during an effect, and
  // peaks belonging to another song simply do not count as ready.
  const peaksForSong = song && wavePeaks?.songId === song.id ? wavePeaks.peaks : null
  const waveformState: 'pending' | 'ready' | 'unavailable' =
    peaksForSong ? 'ready'
      : !song?.audioStoredPath || isYouTube || waveFailedFor === song?.id ? 'unavailable'
        : 'pending'

  const showYouTubeVideo = youtubeNeedsVisibleEmbed()
  const lyricsUntimed = lines.length > 0 && !linesAreTimed(lines)
  const onYouTubeError = (code: number) => toast(youtubeErrorMessage(code), 'warning')

  const togglePlay = () => {
    if (!canPlayback) return
    if (playbackState === 'playing') {
      if (isYouTube) ytRef.current?.pause(); else engine.pause()
      setPlaybackState('paused')
    } else {
      if (isYouTube) ytRef.current?.play(); else engine.play()
      setPlaybackState('playing')
    }
  }

  const seek = (time: number, opts?: { fromRetime?: boolean }) => {
    // Any seek the re-timing strip did NOT cause means the user has moved on, so
    // let go of the line they were adjusting. Without this the latch below never
    // released without a commit, and the strip followed the user around the song
    // offering to re-time audio they were nowhere near.
    if (!opts?.fromRetime) {
      setRetimingLine(null)
      // The loop belongs to the drag. Leaving it running after the user navigates
      // would haul the playhead back to a line they have left.
      endRetimeLoopRef.current()
    }
    if (isYouTube) {
      ytRef.current?.seekTo(time)
    } else {
      engine.seek(time)
    }
    setPosition(time)
    syncPosition(time)
    abLoopControllerRef.current?.syncPosition(time)
  }
  useEffect(() => {
    seekRef.current = seek
  })

  /**
   * Begin (or restart) the loop around a candidate time. Restarts on EVERY drag
   * step: while the thumb is moving you hear fragments, and the moment it stops
   * the window settles into a clean ~2s cycle that repeats the entry until you
   * have decided. Also starts playback, which is what makes the strip's promise
   * ("drag until it lines up with what you hear") true at all — dragging a paused
   * song produced no sound whatsoever.
   */
  const startRetimeLoop = (candidateSec: number, framing: 'start' | 'end' = 'start') => {
    // A start and an end are judged by opposite evidence — silence breaking into the
    // entry, versus the tail running up to the stop — so they get mirrored windows.
    const loop = framing === 'end'
      ? retimeLoopForEnd(candidateSec, duration || undefined)
      : retimeLoopFor(candidateSec, { durationSec: duration || undefined })
    if (!retimeLoopRef.current) retimeWasPausedRef.current = playbackState !== 'playing'
    retimeLoopRef.current = loop
    seek(loop.startSec, { fromRetime: true })
    if (playbackState !== 'playing') {
      if (isYouTube) ytRef.current?.play(); else engine.play()
      setPlaybackState('playing')
    }
  }

  /** Finish re-timing: drop the loop and restore the transport we interrupted. */
  const endRetimeLoop = () => {
    if (!retimeLoopRef.current) return
    retimeLoopRef.current = null
    if (retimeWasPausedRef.current && playbackState === 'playing') {
      if (isYouTube) ytRef.current?.pause(); else engine.pause()
      setPlaybackState('paused')
    }
    retimeWasPausedRef.current = false
  }
  useEffect(() => {
    endRetimeLoopRef.current = endRetimeLoop
  })

  /** Stops loop playlist + manual A/B loop so the user can navigate freely. */
  const interruptPracticeLoops = () => {
    if (useAbLoopPlaylistStore.getState().playlistActive) {
      setPlaylistActive(false)
      playlistCyclesRef.current = 0
    }
    const { abLoop: loop } = usePlayerStore.getState()
    if (isValidABPair(loop.a, loop.b)) {
      // The points have to go — keeping them would drag the playhead straight
      // back to the loop the user just navigated away from. But placing an A–B
      // pair is real work, and losing it to a stray line tap with no notice was
      // silent data loss, so it comes back with one tap.
      const previous = { a: loop.a, b: loop.b }
      setABLoop({ a: null, b: null })
      toast('A–B loop cleared.', 'info', {
        label: 'Undo',
        onClick: () => setABLoop(previous),
      })
    }
  }

  /** Untimed words can be browsed without inventing an audio position or stopping a loop. */
  const goToLyricLine = (index: number) => {
    const lyricLines = useLyricsStore.getState().lines
    if (index < 0 || index >= lyricLines.length) return
    if (!lineHasTiming(lyricLines[index])) {
      useLyricsStore.setState({ selectedLine: index })
      return
    }
    useLyricsStore.setState({ selectedLine: null })
    interruptPracticeLoops()
    seek(linePlaybackStart(lyricLines[index]))
  }

  const stepLyricLine = (delta: -1 | 1) => {
    const { lines: lyricLines, activeLine, selectedLine } = useLyricsStore.getState()
    const next = adjacentLyricLine(lyricLines, activeLine, selectedLine, usePlayerStore.getState().position, delta)
    if (next !== null) goToLyricLine(next)
  }

  const onScrubStart = () => {
    if (usePlayerStore.getState().playbackState !== 'playing') {
      scrubStartedPlayRef.current = true
      if (isYouTube) ytRef.current?.play(); else engine.play()
      setPlaybackState('playing')
    }
  }

  const onScrubEnd = () => {
    endRetimeLoop()
    if (scrubStartedPlayRef.current) {
      scrubStartedPlayRef.current = false
      if (isYouTube) ytRef.current?.pause(); else engine.pause()
      setPlaybackState('paused')
    }
  }

  const pausePlayback = () => {
    if (isYouTube) ytRef.current?.pause()
    else engine.pause()
    if (usePlayerStore.getState().playbackState === 'playing') {
      setPlaybackState('paused')
    }
  }

  const beginAlignment = (mode: AlignMode) => {
    if (mode === 'tap') {
      if (isYouTube) ytRef.current?.play()
      else engine.play()
      setPlaybackState('playing')
    } else {
      pausePlayback()
    }
    setAlignMode(mode)
  }

  useEffect(() => {
    if (!song || !autoAlignOnOpen) return
    // This is a ONE-SHOT route into alignment after add-song. It re-runs whenever
    // `song` changes identity, which is often — so without a guard it fights the
    // user: it re-opens a flow they closed, and it overrides a mode they
    // deliberately switched to (drag -> full align).
    //
    // `alignMode !== null` alone only holds while the flow is still OPEN. Once the
    // user closed it, the very next write to the song — attaching a translation is
    // enough — walked straight back in here and re-opened it. So the shot is
    // recorded per song id, which is what "one-shot" was always supposed to mean.
    if (alignMode !== null) return
    if (autoAlignRoutedForRef.current === song.id) return
    const choice = chooseAutoAlignment(!!song.audioStoredPath, song.lyrics.lines, getDeviceTier(), canPlayback, song.lyrics.alignmentMode)
    // Recorded only when we actually route, so a song that is not yet eligible
    // (no lyrics attached yet, say) can still be routed once it becomes eligible.
    if (choice) {
      autoAlignRoutedForRef.current = song.id
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot route into alignment after add-song
      beginAlignment(choice)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song, autoAlignOnOpen])

  // Manual gap recovery (round 9, R9-2): re-transcribe the recoverable gaps of a
  // stored song on demand from the EditMode banner. OVERRIDES the once-guard —
  // re-attempts even at the current gapRecoveryVersion (auto only runs once).
  const handleRecoverGaps = async () => {
    if (!song || !hasStoredAudio || recoveringGaps) return
    setRecoveringGaps(true)
    setRecoverGapsStatus('Recovering…')
    try {
      const result = await recoverGapsForStoredSong({
        lyrics: song.lyrics,
        songId: song.id,
        isCancelled: () => false,
        onProgress: (n) =>
          setRecoverGapsStatus(n > 0 ? `Recovering ${n} section${n === 1 ? '' : 's'}…` : 'Recovering…'),
        isolateVocals: gapRecoveryIsolatesVocals,
        onSeparating: () => setRecoverGapsStatus('Isolating vocals…'),
        highAccuracy: false,
        timestampMode: 'segment',
      })
      if (!result) {
        toast('No unaligned sections to recover.', 'info')
        return
      }
      // Gap recovery can fill/retime holes relative to whatever a stored
      // translation was fitted against — re-fit before persisting so the
      // pairing never ships stale (Task 12).
      const refittedLyrics = await refitStaleTranslation(song.lyrics.lines, result.lyrics, {
        title: song.title,
        artist: song.artist,
      })
      const updated = { ...song, lyrics: refittedLyrics }
      await db.songs.put(updated)
      setSong(updated)
      setLines(updated.lyrics.lines)
      toast(
        result.filledCount > 0
          ? `Recovered ${result.filledCount} section${result.filledCount === 1 ? '' : 's'}.`
          : 'The audio could not be re-heard for these sections.',
        result.filledCount > 0 ? 'info' : 'warning',
      )
    } catch {
      toast('Gap recovery failed — try again.', 'warning')
    } finally {
      setRecoveringGaps(false)
      setRecoverGapsStatus(null)
    }
  }

  // Cheap enough to memoize on the song reference (not per frame): reconstructs the
  // alignment view + runs pure hole detection. Only auto-aligned songs qualify.
  const recoverableGapCount = useMemo(
    () => (song && song.lyrics.alignmentMode === 'auto' ? countRecoverableHoles(song.lyrics) : 0),
    [song],
  )

  /** Adopt a newly-timed song. `closeFlow` is false for auto-align: closing in
   * the same tick the flow reaches its 'done' stage meant its success screen —
   * and the low-confidence warning with its "re-run with vocal isolation"
   * button — rendered for zero frames, so the modal just vanished and the user
   * had no idea whether the result was trustworthy. The flow closes itself
   * through its own Close button instead. Tap-through has no result screen, so
   * it still closes on completion. */
  /**
   * The user dragged the first line onto the audio. That single delta reconciles
   * the whole imported LRC, because it is the same master shifted by a constant.
   */
  const applyDragOffset = async (
    lineIndex: number,
    droppedAtSec: number,
    { clamped }: { clamped: boolean },
  ) => {
    if (!song) return
    // Clamped means the thumb was pinned to the window edge — the user ran out of
    // slider rather than found the spot, so this must NOT be persisted as truth.
    //
    // It used to escalate to full alignment on the premise that a difference one
    // shift cannot express means a different master. That premise no longer holds:
    // the strip's step buttons walk the line out to any distance, and the common
    // case here is a song whose instrumental intro is simply longer than the
    // timings expect — a constant shift the user can now place by hand. So point
    // them at the way forward and leave them on the screen they were already
    // using; "Run full alignment instead" is still there for a real mismatch.
    if (clamped) {
      toast("That's as far as the slider reaches — use +10s to move further, or run full alignment.", 'info')
      return
    }

    const current = song.lyrics.lines
    const delta = offsetForLine(current, lineIndex, droppedAtSec)
    const shifted = shiftLinesBy(current, delta)
    const updated: Song = {
      ...song,
      lyrics: {
        ...song.lyrics,
        lines: shifted,
        // Stamp it aligned so opening the song again does not ask a second time.
        alignmentMode: 'auto',
        // Pin what the user placed, so a later re-align keeps their reference point.
        timingAnchors: [
          ...(song.lyrics.timingAnchors ?? []).filter((a) => a.lineIndex !== lineIndex),
          { lineIndex, time: droppedAtSec, source: 'user' as const },
        ],
      },
    }
    await db.songs.put(updated)
    setSong(updated)
    setLines(shifted)
    setAlignMode(null)
  }

  const applyAlignedSong = async (updated: Song, { closeFlow = true }: { closeFlow?: boolean } = {}) => {
    // Auto-align (and tap-through, via handleTapComplete) can re-time AND
    // re-split lines relative to whatever a stored translation was fitted
    // against — re-fit before adopting the new lines so the pairing never
    // ships stale.
    const prevLines = song?.lyrics.lines ?? []

    // Adopt the aligned result FIRST, before any await. Deferring it behind the
    // re-fit leaves a window in which the arming effect still sees the
    // pre-align song (alignmentMode 'manual'), so chooseAutoAlignment returns
    // 'auto' and re-opens a flow the user may have just closed. The re-fit is a
    // refinement of a result we already have; it must not gate adopting it.
    setSong(updated)
    setLines(updated.lyrics.lines)
    if (closeFlow) setAlignMode(null)

    const refitted = await refitStaleTranslation(prevLines, updated.lyrics, {
      title: updated.title,
      artist: updated.artist,
    })
    if (refitted !== updated.lyrics) {
      updated = { ...updated, lyrics: refitted }
      await db.songs.put(updated)
      setSong(updated)
      setLines(updated.lyrics.lines)
    }
    // Yield so Whisper/Demucs workers finish tearing down and release WebGPU
    // memory before we load the embedding model for word-pair coloring.
    const yieldMs = getDeviceTier() === 'lite' ? 150 : 0
    setTimeout(() => {
      const before = updated.lyrics.lines
      runLyricsEnrichment(
        before,
        updated.lyrics.sourceLanguage,
        updated.lyrics.enrichmentVersion,
        updated.lyrics.transcriptWords,
        updated.lyrics.phrases,
      )
        .then((enriched) => {
          if (enrichmentMadeProgress(before, enriched, updated.lyrics.enrichmentVersion)) {
            void persistEnrichedLines(updated, enriched, true)
          }
        })
    }, yieldMs)
  }

  // Switch the rendered rows to the canonical sung phrases (Phase 3, D1 opt-in).
  // The phrase rows already carry reconciled tokens; re-run enrichment so each new
  // row gets its own furigana/grammar, then persist with the sheet snapshot intact.
  const applySungPhrasing = async () => {
    if (!song?.lyrics.phrases?.length || phrasingBusy) return
    setPhrasingBusy(true)
    try {
      // Sync phrase translations from current sheet lines before projecting onto
      // phrase rows, so hasTranslation stays true and side-by-side can be used.
      const freshPhrases = remapPhraseTranslations(song.lyrics.lines, song.lyrics.phrases)
      const applied = applySungLayout({ ...song.lyrics, phrases: freshPhrases })
      const base: Song = { ...song, lyrics: applied }
      await db.songs.put(base)
      setSong(base)
      setLines(applied.lines)
      const enriched = await runLyricsEnrichment(
        applied.lines,
        applied.sourceLanguage,
        applied.enrichmentVersion,
        applied.transcriptWords,
      )
      await persistEnrichedLines(base, enriched, true)
    } finally {
      setPhrasingBusy(false)
    }
  }

  const restoreSheetPhrasing = async () => {
    if (!song?.lyrics.sheetLinesSnapshot || phrasingBusy) return
    setPhrasingBusy(true)
    try {
      const reverted = revertToSheetLayout(song.lyrics)
      const base: Song = { ...song, lyrics: reverted }
      await db.songs.put(base)
      setSong(base)
      setLines(reverted.lines)
    } finally {
      setPhrasingBusy(false)
    }
  }

  const handleTapComplete = async (lines: TimedLine[]) => {
    if (!song) return
    const updated: Song = {
      ...song,
      lyrics: { ...song.lyrics, lines },
      syncState: computeSyncState({ ...song, lyrics: { ...song.lyrics, lines } }),
    }
    await db.songs.put(updated)
    await applyAlignedSong(updated)
  }

  const handleEditLines = async (lines: TimedLine[], meta?: TranslationApplyMeta) => {
    if (!song) return
    setLines(lines)
    const timingChanged = lines.some(
      (l, i) =>
        l.startTime !== song.lyrics.lines[i]?.startTime
        || l.endTime !== song.lyrics.lines[i]?.endTime,
    )
    const translationChanged = lines.some((l, i) => l.translation !== song.lyrics.lines[i]?.translation)
    const phrases = song.lyrics.phrases?.length && translationChanged
      ? remapPhraseTranslations(lines, song.lyrics.phrases)
      : song.lyrics.phrases
    const updated: Song = {
      ...song,
      lyrics: {
        ...song.lyrics,
        lines,
        enrichmentVersion: undefined,
        // Clear the flag only on the lines actually retimed — a hand edit is
        // ground truth for THAT line and says nothing about the others.
        ...(timingChanged
          ? { lineAlignmentQuality: retimeQuality(song.lyrics.lineAlignmentQuality, song.lyrics.lines, lines) }
          : {}),
        ...(phrases !== song.lyrics.phrases ? { phrases } : {}),
        // Provenance from a fresh translation fit (SecondLanguagePanel), so
        // repair (Task 11) and re-fitting (Task 12) can use it. Absent when the
        // edit wasn't a translation apply — leaves the stored fields untouched.
        ...(meta
          ? {
              unplacedTranslations: meta.unplaced,
              translationSource: meta.source,
              translationPairing: meta.pairing,
            }
          : {}),
      },
      syncState: computeSyncState({ ...song, lyrics: { ...song.lyrics, lines } }),
    }
    setSong(updated)
    await db.songs.put(updated)
    if (linesNeedEnrichment(lines, updated.lyrics.enrichmentVersion)) {
      enrichLines(lines, song.lyrics.sourceLanguage, song.lyrics.transcriptWords)
        .then(runWordColoring)
        .then((enriched) => {
          if (
            enriched.length === lines.length
            && enrichmentMadeProgress(lines, enriched, updated.lyrics.enrichmentVersion)
          ) {
            void persistEnrichedLines(updated, enriched, true)
          }
        })
    } else if (linesNeedAlignment(lines, updated.lyrics.enrichmentVersion) && canRunWordAlignment()) {
      runWordColoring(lines)
        .then((enriched) => {
          if (enriched.length === lines.length && enrichmentMadeProgress(lines, enriched, updated.lyrics.enrichmentVersion)) {
            void persistEnrichedLines(updated, enriched, true)
          }
        })
    }
  }

  /** Repair popover candidates for one flagged row (Task 11 Step 5): score the
   * row's original against nearby rows' translations (i-2..i+2) plus every
   * unplaced pasted line, via the cached embedder. This ranks alternatives for
   * ONE row the user already chose to inspect — a different, easier problem
   * from deciding which rows to flag in the first place (that's structural
   * facts only, in LyricDisplay), so it is unaffected by the confidence result
   * that ruled out a confidence-driven marker. */
  const handleFetchRepairCandidates = async (lineIndex: number): Promise<RepairCandidate[]> => {
    const rows = song?.lyrics.lines ?? []
    const original = rows[lineIndex]?.original ?? ''
    if (!original.trim()) return []

    const nearbyIndices: number[] = []
    for (let j = Math.max(0, lineIndex - 2); j <= Math.min(rows.length - 1, lineIndex + 2); j++) {
      if (j !== lineIndex && hasVisibleTranslation(rows[j])) nearbyIndices.push(j)
    }
    const nearbyTexts = nearbyIndices.map((j) => rows[j].translation)
    const unplacedTexts = (song?.lyrics.unplacedTranslations ?? []).map((u) => u.text)
    const candidateTexts = [...nearbyTexts, ...unplacedTexts]
    if (candidateTexts.length === 0) return []

    const sourceFor = (i: number): 'nearby' | 'unplaced' => (i < nearbyTexts.length ? 'nearby' : 'unplaced')
    try {
      const { embedTexts } = await import('../ai-pipeline/textEmbedder')
      const { cosineSimilarity } = await import('../ai-pipeline/wordAligner')
      const vecs = await embedTexts([original, ...candidateTexts])
      const originalVec = vecs[0]
      return candidateTexts.map((text, i) => ({
        text,
        score: cosineSimilarity(originalVec, vecs[i + 1]),
        source: sourceFor(i),
        // Which row this text currently belongs to, so the picker can say so:
        // choosing it copies the sentence onto this row, and without the label
        // there is no way to tell which row it came from.
        ...(i < nearbyTexts.length ? { sourceLineIndex: nearbyIndices[i] } : {}),
      }))
    } catch {
      // Embedder unavailable (manual tier, worker load failure) — still offer
      // the candidates, unranked, rather than nothing.
      return candidateTexts.map((text, i) => ({
        text,
        score: 0,
        source: sourceFor(i),
        ...(i < nearbyTexts.length ? { sourceLineIndex: nearbyIndices[i] } : {}),
      }))
    }
  }

  /** Commit a chosen replacement translation for one row (Task 11 repair),
   * through the same persistence path as any other hand edit. */
  const handleChooseRepair = (lineIndex: number, text: string, source: 'nearby' | 'unplaced') => {
    if (!song) return
    const next = song.lyrics.lines.map((l, i) =>
      (i === lineIndex ? applyLineTextPatch(l, { translation: text }) : l),
    )
    // Promoting an unplaced pasted line RESOLVES it: it is now a row's
    // translation, so it must leave the unplaced list. Leaving it there showed
    // the same sentence twice — once as the row, once under "1 line weren't
    // placed" — and kept offering it as a candidate, so the count never went
    // down. Edit mode's AlignmentEditor already resolves orphans this way
    // (EditMode recomputes from what it placed); this path did not.
    // Remove ONE occurrence, not every match: duplicate pasted lines are real,
    // and only the one the user picked has been placed. A 'nearby' pick changes
    // nothing here — that text came from a row, not from this list.
    const unplaced = song.lyrics.unplacedTranslations ?? []
    let removedOne = false
    const remainingUnplaced = source === 'unplaced'
      ? unplaced.filter((u) => {
        if (removedOne || u.text !== text) return true
        removedOne = true
        return false
      })
      : unplaced
    // Record that the user hand-fixed this pairing (IMPORTANT 3): stamp
    // `translationPairing.userEdited` so a later automatic re-fit
    // (refitStaleTranslation) skips instead of silently re-deriving from the
    // stored paste and discarding the pick the user just made. Other pairing
    // fields are carried through unchanged — this call isn't a fresh fit.
    void handleEditLines(next, {
      source: song.lyrics.translationSource ?? '',
      unplaced: remainingUnplaced,
      pairing: {
        ...(song.lyrics.translationPairing ?? {
          method: 'index',
          meanConfidence: 1,
          flaggedLineCount: 0,
          version: TRANSLATION_PAIRING_VERSION,
        }),
        userEdited: true,
      },
    })
  }

  const progress = duration > 0 ? Math.min(1, position / duration) : 0
  const isJapanese = song?.lyrics.sourceLanguage === 'ja'
  const hasTranslation = !!song?.lyrics.lines.some(hasVisibleTranslation)

  const sungLayoutActive = song?.lyrics.phraseLayout === 'sung'
  const phraseSheetRows = sungLayoutActive ? (song?.lyrics.sheetLinesSnapshot ?? []) : (song?.lyrics.lines ?? [])
  const phraseChanges =
    song?.lyrics.phrases?.length ? summarizePhraseChanges(phraseSheetRows, song.lyrics.phrases) : []

  // Why a more powerful re-align pass is recommended: 'segment-blocks' (the
  // transcript grouped multiple lines into shared chunks) or 'weak-labels'
  // (many lines could not be verified against the audio). Drives the Edit-mode
  // hint; the Play-mode "Accurate readings" banner keys on segment-blocks only.
  const realignReason = song
    ? accurateRealignReason(
        song.lyrics.lines,
        song.lyrics.transcriptWords,
        song.lyrics.lineAlignmentQuality,
        getDeviceTier(),
      )
    : null
  const suggestWordLevelAlign = realignReason === 'segment-blocks' && hasStoredAudio

  // Sync playback rate whenever speed changes or audio source becomes available.
  useEffect(() => {
    if (isYouTube) {
      ytRef.current?.setRate(speed)
    } else {
      engine.setRate(speed)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speed, isYouTube])

  useEffect(() => {
    if (isYouTube) {
      ytRef.current?.setVolume(volume)
    } else {
      engine.setVolume(volume)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volume, isYouTube])

  useEffect(() => {
    if (alignMode) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault()
        if (e.repeat) return
        togglePlay()
        return
      }

      if (e.code === 'ArrowLeft' || e.key === 'ArrowLeft') {
        e.preventDefault()
        useLyricsStore.setState({ selectedLine: null })
        interruptPracticeLoops()
        const pos = usePlayerStore.getState().position
        seek(Math.max(0, pos - SEEK_STEP_SEC))
        return
      }

      if (e.code === 'ArrowRight' || e.key === 'ArrowRight') {
        e.preventDefault()
        useLyricsStore.setState({ selectedLine: null })
        interruptPracticeLoops()
        const pos = usePlayerStore.getState().position
        const end = Math.max(duration, engine.duration ?? 0)
        seek(Math.min(end, pos + SEEK_STEP_SEC))
        return
      }

      if (e.code === 'ArrowDown' || e.key === 'ArrowDown') {
        e.preventDefault()
        stepLyricLine(1)
        return
      }

      if (e.code === 'ArrowUp' || e.key === 'ArrowUp') {
        e.preventDefault()
        stepLyricLine(-1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alignMode, isYouTube, playbackState, position, duration])

  const cycleFurigana = () =>
    setFuriganaMode(furiganaMode === 'none' ? 'romaji' : furiganaMode === 'romaji' ? 'furigana' : 'none')

  const toggleArm = (which: 'a' | 'b') => armAB(armingAB === which ? null : which)
  const abLoopError = abPairError(abLoop.a, abLoop.b)

  const applyPlaylistEntry = (entry: { a: number; b: number }, index: number) => {
    setABLoop({ a: entry.a, b: entry.b })
    setPlaylistIndex(index)
    playlistCyclesRef.current = 0
    seek(entry.a)
  }

  useEffect(() => {
    onLoopCycleRef.current = () => {
      const state = useAbLoopPlaylistStore.getState()
      if (!state.playlistActive) return
      const entries = state.playlists[songId] ?? []
      if (entries.length === 0) return

      playlistCyclesRef.current += 1
      const repeatCount = state.playlistRepeatCount
      if (!shouldAdvancePlaylistAfterCycle(playlistCyclesRef.current, repeatCount)) return

      playlistCyclesRef.current = 0
      const nextIndex = wrapPlaylistIndex(state.playlistIndex, entries.length)
      applyPlaylistEntry(entries[nextIndex], nextIndex)
    }
  })

  const handleSaveToPlaylist = () => {
    if (!isValidABPair(abLoop.a, abLoop.b)) return
    const hint = song ? lyricHintForAbLoop(song.lyrics.lines, abLoop.a!, abLoop.b!) : null
    addEntry(songId, createPlaylistEntry(abLoop.a!, abLoop.b!, hint ?? undefined))
  }

  const handleTogglePlaylist = () => {
    if (playlistActive) {
      setPlaylistActive(false)
      playlistCyclesRef.current = 0
      setABLoop({ a: null, b: null })
      return
    }
    if (playlistEntries.length === 0) return
    setPlaylistActive(true)
    applyPlaylistEntry(playlistEntries[0], 0)
  }

  const handleLoadPlaylistEntry = (entry: { id: string; a: number; b: number }, index: number) => {
    applyPlaylistEntry(entry, index)
  }

  const abExportCanIncludeSrt = !!(
    song
    && (
      (isValidABPair(abLoop.a, abLoop.b)
        && abLoopHasTimedLyrics(song.lyrics.lines, abLoop.a!, abLoop.b!))
      || abLoopPlaylistHasTimedLyrics(song.lyrics.lines, playlistEntries)
    )
  )
  const validPlaylistExportEntries = getValidPlaylistExportSegments(playlistEntries)
  const showPlaylistExport = localAudioPlayable && validPlaylistExportEntries.length > 0

  const handleAttachLocalAudio = async (file: File) => {
    if (!song) return
    setAttachAudioError('')
    setAttachingAudio(true)
    try {
      const { audioStoredPath } = await attachAudioToSong(song.id, file)
      const albumArtUrl = await resolveCoverArt({
        title: song.title,
        artist: song.artist,
        audioFile: file,
        youtubeThumbnailUrl: song.albumArtUrl,
      })
      // The stored vocal-activity envelope describes the OLD audio. Keeping it
      // would snap re-timed lines onto onsets from a track that is no longer
      // playing, which is worse than not snapping — so it goes with the audio.
      // The decoded waveform describes the old audio as surely as the envelope does.
      setWavePeaks(null); setWaveFailedFor(null); waveRequestedForRef.current = null
      const { vocalActivity: _staleSignal, ...lyricsWithoutSignal } = song.lyrics
      const updated: Song = {
        ...song,
        audioStoredPath,
        lyrics: lyricsWithoutSignal,
        ...(albumArtUrl ? { albumArtUrl } : {}),
      }
      await db.songs.put(updated)
      const audioFile = await getAudioFile(song.id)
      const loadVolume = usePlayerStore.getState().volume
      await engine.load(audioFile, loadVolume)
      setDuration(Math.max(engine.duration, 0))
      engine.setVolume(loadVolume)
      const resumeAt = usePlayerStore.getState().position
      if (resumeAt > 0) {
        engine.seek(resumeAt)
        setPosition(resumeAt)
        syncPosition(resumeAt)
      }
      setSong(updated)
      setLocalAudioLoadFailed(false)
    } catch (e: unknown) {
      setAttachAudioError(e instanceof Error ? e.message : 'Could not add audio file')
    } finally {
      setAttachingAudio(false)
    }
  }

  /** Replacing overwrites `lines` wholesale — hand-tapped timing and an attached
   * translation go with it, and nothing brings them back. Confirm first, naming
   * exactly what is lost; silent when the import carries its own timing or
   * translation, so the dialog stays meaningful. */
  const handleReplaceLyrics = async (imported: TimedLine[]) => {
    if (!song) return
    const loss = describeReplaceLoss(song.lyrics.lines, imported)
    if (loss) {
      setPendingReplace({ imported, loss })
      return
    }
    await applyReplaceLyrics(imported)
  }

  const applyReplaceLyrics = async (imported: TimedLine[]) => {
    if (!song) return
    setPendingReplace(null)
    setShowLyricsReimport(false)
    const sourceLanguage = inferSourceLanguage(imported)
    const translationLanguage: Language = sourceLanguage === 'ja' ? 'en' : 'ja'
    const updated: Song = {
      ...song,
      lyrics: {
        ...song.lyrics,
        lines: imported,
        sourceLanguage,
        translationLanguage,
        enrichmentVersion: undefined,
        transcriptWords: undefined,
      },
      syncState: computeSyncState({ ...song, lyrics: { ...song.lyrics, lines: imported } }),
    }
    setSong(updated)
    setLines(imported)
    await db.songs.put(updated)
    if (linesNeedEnrichment(imported, undefined)) {
      runLyricsEnrichment(imported, sourceLanguage)
        .then((enriched) => {
          if (enrichmentMadeProgress(imported, enriched, undefined)) {
            void persistEnrichedLines(updated, enriched, true)
          }
        })
    }
  }

  const handleExportAbLoop = async () => {
    if (!song?.audioStoredPath || !isValidABPair(abLoop.a, abLoop.b)) return
    setAbExportError('')
    setAbExportKind('loop')
    setAbExporting(true)
    try {
      const audioFile = await getAudioFile(song.id)
      await exportAbLoopClip({
        audioFile,
        lines: song.lyrics.lines,
        artist: song.artist,
        title: song.title,
        a: abLoop.a!,
        b: abLoop.b!,
        includeSrt: abExportIncludeSrt && abExportCanIncludeSrt,
      })
    } catch (e: unknown) {
      setAbExportError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setAbExporting(false)
      setAbExportKind(null)
    }
  }

  const handleExportAbLoopPlaylist = async () => {
    if (!song?.audioStoredPath || validPlaylistExportEntries.length === 0) return
    setAbExportError('')
    setAbExportKind('playlist')
    setAbExporting(true)
    try {
      const audioFile = await getAudioFile(song.id)
      await exportAbLoopPlaylistClip({
        audioFile,
        lines: song.lyrics.lines,
        artist: song.artist,
        title: song.title,
        entries: playlistEntries,
        includeSrt: abExportIncludeSrt && abExportCanIncludeSrt,
      })
    } catch (e: unknown) {
      setAbExportError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setAbExporting(false)
      setAbExportKind(null)
    }
  }

  if (songMissing) {
    return (
      <div role="alert" className="h-full bg-cinnabar-950 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-cinnabar-900 border border-cinnabar-800 flex items-center justify-center text-cinnabar-accent/70 text-xl">♪</div>
        <p className="text-white/80 text-sm font-medium text-balance">This song isn't in your library</p>
        <p className="text-white/60 text-xs text-pretty max-w-[18rem] leading-relaxed">
          It may have been deleted, or the link came from another device — songs are stored
          on the device that added them, not in an account.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-2 min-h-11 px-4 rounded-xl bg-cinnabar-accent text-cinnabar-950 text-sm font-medium touch-manipulation active:scale-[0.97] transition-transform"
        >
          Back to library
        </button>
      </div>
    )
  }

  return (
    <div
      className="h-full overflow-hidden bg-cinnabar-950 flex flex-col w-full max-w-7xl mx-auto md:border-x border-cinnabar-900/80"
      onClick={() => { if (armingAB) armAB(null) }}
    >
      {lyricsLoading && <LoadingOverlay message={lyricsLoading.message} detail={lyricsLoading.detail} />}
      {abExporting && (
        <LoadingOverlay
          message={abExportKind === 'playlist' ? 'Exporting loop playlist…' : 'Exporting A-B loop…'}
          detail="Trimming audio and syncing subtitles"
        />
      )}
      {/* Top bar */}
      <header className="flex items-center gap-2 px-4 py-2.5 border-b border-cinnabar-900 shrink-0">
        {/* Back, the mode pill and Settings are all shrink-0, so on a ~320px screen
            they left the title about 40px and it truncated to "Yu…". Dropping the
            word "Back" below `sm` gives that space back to the song name. The
            aria-label keeps the accessible name identical at every width. */}
        <button
          onClick={onBack}
          aria-label="← Back"
          className="shrink-0 min-h-11 min-w-11 flex items-center justify-center text-white/65 hover:text-white text-xs touch-manipulation transition-colors duration-150 ease-out active:scale-[0.96]"
        >
          ←<span className="hidden sm:inline">&nbsp;Back</span>
        </button>
        {song && (
          <div className="flex-1 min-w-0 px-1">
            <p className="text-sm text-white/85 truncate font-medium">{song.title}</p>
            {song.artist && <p className="text-[11px] text-white/60 truncate">{song.artist}</p>}
          </div>
        )}
        <div className="flex items-center gap-2 shrink-0">
          <PlayEditToggle mode={mode} onChange={setMode} />
          {/* Same reason as Back above: at 320px this cluster held 187px of the
              header and the song title was left with 41px, truncating "Guitar" to
              a stub. The gear alone carries it on a phone; the word returns at
              `sm`. The library header already reads "⚙ Settings", so this also
              makes the two headers agree. */}
          <button
            onClick={() => onSettings?.()}
            aria-label="Settings"
            className="shrink-0 min-h-11 min-w-11 flex items-center justify-center text-white/65 hover:text-white text-xs touch-manipulation transition-colors duration-150 ease-out active:scale-[0.96]"
          >
            ⚙<span className="hidden sm:inline">&nbsp;Settings</span>
          </button>
        </div>
      </header>

      {wordColorProgress && (
        <WordColorProgressBanner done={wordColorProgress.done} total={wordColorProgress.total} />
      )}

      {/* Stored audio failed to load and there is no YouTube fallback: playback is
          disabled, so offer a way to re-attach a file rather than a dead player. */}
      {localAudioLoadFailed && !isYouTube && hasStoredAudio && (
        <Banner
          severity="error"
          actionSlot={
            <label className="shrink-0 self-start px-2.5 py-1.5 rounded-lg bg-cinnabar-accent text-cinnabar-950 text-[11px] font-semibold min-h-8 inline-flex items-center touch-manipulation cursor-pointer focus-within:border-cinnabar-accent focus-within:ring-1 focus-within:ring-cinnabar-accent">
              {attachingAudio ? 'Adding…' : 'Re-attach audio'}
              <input
                type="file"
                accept="audio/*"
                className="sr-only"
                disabled={attachingAudio}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleAttachLocalAudio(file)
                  e.target.value = ''
                }}
              />
            </label>
          }
        >
          Couldn&apos;t load this song&apos;s audio file. {attachAudioError || 'It may be missing or in an unsupported format.'}
        </Banner>
      )}

      {mode === 'play' && canPlayback && anchorTargetActive !== null && (
        <DragRetimeStrip
          lineIndex={anchorTargetActive}
          lineText={lines[anchorTargetActive]?.original}
          startSec={lines[anchorTargetActive]?.startTime ?? 0}
          remaining={anchorTargets.length}
          peaks={peaksForSong}
          waveformState={waveformState}
          positionSec={position}
          onPreview={(t) => {
            // Latch the line before seeking — seek recomputes activeLine, which
            // would otherwise drop the target out from under this control. The
            // flag is what stops seek() from releasing the latch it just set.
            setRetimingLine(anchorTargetActive)
            startRetimeLoop(t)
          }}
          onCommit={(i, t, o) => {
            setRetimingLine(null)
            endRetimeLoop()
            void handleTapAnchor(i, t, o)
          }}
        />
      )}

      {/* Timings that came from an external catalogue are the same master but
          typically about a second out, so offer a nudge. Timings the user
          supplied themselves (a .lrc/.srt alongside their own audio) are very
          likely exact, and timings we produced are exact by construction — stay
          quiet for those rather than inviting damage to something already right. */}
      {mode === 'play' && canPlayback && !lyricsUntimed
        && song?.lyrics.timingSource === 'lrclib'
        && song?.lyrics.alignmentMode !== 'auto' && (
        <Banner severity="info">
          <span className="flex items-center gap-3 flex-wrap">
            <span>Lyrics not lining up? These timings came from a lyrics database.</span>
            {/* The AUTOMATIC route leads. Catalogue timings are exactly the case the LRC
                prior exists for: `AutoAlignFlow` already reconciles against them via
                `applyLrcPrior`, and measured over 8 song-mode pairs that beat aligning
                from scratch on all 8 at every prior error size, cutting mean p90 error
                from 5.47s to 1.44s (docs/superpowers/audits/2026-09-28-measurement-ledger.md,
                L12). What was missing was not the capability but the way IN: this banner
                used to offer only the manual offset drag, which is two taps away from the
                path it should be leading to. The manual drag stays as the fallback for
                timings that are merely offset. */}
            {canAutoAlign() && hasStoredAudio && (
              <button
                type="button"
                data-testid="realign-from-timings"
                onClick={() => beginAlignment('auto')}
                title="Transcribes the song once and re-times every line using these timings as a guide"
                className="shrink-0 px-3 py-1.5 rounded-lg bg-cinnabar-800 border border-cinnabar-700 text-white text-xs min-h-11 hover:bg-cinnabar-700 transition-colors"
              >
                Re-align from these
              </button>
            )}
            <button
              type="button"
              data-testid="lineup-lyrics"
              onClick={() => setAlignMode('offset')}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-cinnabar-950 border border-cinnabar-800 text-white/85 text-xs min-h-11 hover:bg-cinnabar-800 transition-colors"
            >
              Line them up
            </button>
          </span>
        </Banner>
      )}

      {mode === 'play' && lyricsUntimed && canPlayback && (
        <Banner severity="info">
          Lyrics aren&apos;t timed yet. Open Edit → Tap-through to time each line as the song plays
          {hasStoredAudio ? ', or use Auto-align.' : ', or add an audio file for AI align.'}
        </Banner>
      )}

      {/* Approximate-timing note. Deliberately does NOT push word-level "Re-align":
          that pass is measurably worse on long tracks (the exact case this fires
          for). The reliable fix is tapping a line as it plays — the tap-anchor
          prompt above already offers that — or fine-tuning in Edit. */}
      {mode === 'play' && suggestWordLevelAlign && !accurateReadingsDismissed && (
        <Banner
          severity="info"
          onDismiss={() => setAccurateReadingsDismissed(true)}
        >
          {/* The banner used to name only manual work — tap a line, or go to Edit. The app
              already knows the automatic path is better here: `realignReason` is
              'segment-blocks', i.e. the stored transcript grouped several lines into shared
              chunks, which is exactly what a re-transcription fixes, and that path also
              reconciles against the existing timings (measured 8/8 better than aligning from
              scratch, mean absP90 5.47s -> 1.44s; ledger L12) and picks its timestamp mode
              itself. So the one-tap route leads and the manual advice follows. */}
          <span className="flex items-center gap-3 flex-wrap">
            <span>Some line timings are approximate.</span>
            {canAutoAlign() && hasStoredAudio && (
              <button
                type="button"
                data-testid="realign-approximate"
                onClick={() => beginAlignment('auto')}
                title="Transcribes the song once and re-times every line, using these timings as a guide"
                className="shrink-0 px-3 py-1.5 rounded-lg bg-cinnabar-800 border border-cinnabar-700 text-white text-xs min-h-11 hover:bg-cinnabar-700 transition-colors"
              >
                Re-align
              </button>
            )}
            <span className="text-xs text-white/60">or adjust a line&apos;s timing in Edit</span>
          </span>
        </Banner>
      )}

      {mode === 'play' && (isJapanese || hasTranslation || phraseChanges.length > 0) && (
        <div className={`${displayToolbarRow} md:py-2.5 py-2`}>
          <p className="text-xs text-white/60 text-pretty shrink-0 hidden sm:block">Lyrics display</p>
          <DisplayMenu
            isJapanese={isJapanese}
            hasTranslation={hasTranslation}
            furiganaMode={furiganaMode}
            showTranslation={showTranslation}
            lyricsLayout={lyricsLayout}
            wordPairColoringAvailable={getDeviceTier() !== 'manual'}
            phrasingAvailable={phraseChanges.length > 0}
            sungLayoutActive={sungLayoutActive}
            phrasingBusy={phrasingBusy}
            clozeMode={clozeMode}
            clozeDifficulty={clozeDifficulty}
            // The drill blanks tokens, so with no word data on this song the
            // toggle can only lie: enabled, checked, and visibly doing nothing.
            // Tokenization is background work that can fail or be skipped (the
            // enrichment effect is gated on word alignment being available), so
            // this is a normal state, not an error.
            clozeAvailable={lines.some((l) => hasClozeBlanks(l.tokens, clozeDifficulty))}
            onToggleCloze={() => setClozeMode(!clozeMode)}
            onClozeDifficulty={setClozeDifficulty}
            onFuriganaCycle={cycleFurigana}
            onToggleTranslation={() => setShowTranslation(!showTranslation)}
            onToggleLayout={() => setLyricsLayout(lyricsLayout === 'sideBySide' ? 'stacked' : 'sideBySide')}
            onTogglePhrasing={sungLayoutActive ? restoreSheetPhrasing : applySungPhrasing}
          />
        </div>
      )}

      {isYouTube && !showYouTubeVideo && (
        <YouTubePlayer
          ref={ytRef}
          videoId={ytVideoId}
          startSeconds={currentSongId === songId ? position : 0}
          audioOnly
          onError={onYouTubeError}
        />
      )}

      {/* Main: lyrics + controls. Controls dock to the bottom on mobile, sidebar on md+. */}
      {/* Sidebar beside the lyrics on a wide OR short-and-wide viewport. A phone
          held sideways used to stack header + toolbar + dock down a 360px
          viewport, leaving under one lyric row visible. */}
      <div className="flex flex-1 min-h-0 flex-col md:flex-row md:items-stretch [@media(max-height:520px)_and_(min-width:560px)]:flex-row [@media(max-height:520px)_and_(min-width:560px)]:items-stretch">
        <div className="flex flex-1 min-h-0 flex-col min-w-0">
          {mode === 'play' ? (
            <LyricDisplay
              key={songId}
              onStepLine={stepLyricLine}
              onStudyStart={() => {
                const wasPlaying = usePlayerStore.getState().playbackState === 'playing'
                if (wasPlaying) pausePlayback()
                return wasPlaying
              }}
              onStudyResume={() => {
                if (!canPlayback || usePlayerStore.getState().playbackState === 'playing') return
                if (isYouTube) ytRef.current?.play(); else engine.play()
                setPlaybackState('playing')
              }}
              abLoop={abLoop}
              armingAB={armingAB}
              position={position}
              playlistActive={playlistActive}
              playlistEntries={playlistEntries}
              playlistIndex={playlistIndex}
              unplacedTranslations={song?.lyrics.unplacedTranslations}
              translationMismatch={song?.lyrics.translationPairing?.method === 'mismatch'}
              onFetchRepairCandidates={handleFetchRepairCandidates}
              onChooseRepair={handleChooseRepair}
              onLineClick={(line) => {
              if (armingAB) {
                if (!lineHasTiming(line)) {
                  toast('This line has no timing yet. Choose a timed line, or add timing in Edit.', 'warning')
                  return
                }
                const patch = abLoopPatchFromLineTap(armingAB, line, abLoop)
                const next = { ...abLoop, ...patch }
                setABLoop(patch)
                const t = patch[armingAB]
                if (t === undefined) return
                // When this tap completes a valid pair, land the playhead at the
                // loop START, not the just-tapped endpoint. A B-tap seeks to b,
                // leaving the wrap detector's lastPos === b; the edge-triggered
                // wrap (lastPos < b) can then never fire, so the freshly-armed
                // loop would never actually loop even though the UI says "Looping".
                seek(isValidABPair(next.a, next.b) ? next.a! : t)
              } else {
                const idx = useLyricsStore.getState().lines.indexOf(line)
                if (idx >= 0) goToLyricLine(idx)
              }
            }} />
          ) : (
            <EditMode
              lines={lines}
              playhead={() => (isYouTube ? position : engine.position)}
              playheadPosition={position}
              seek={seek}
              onScrubPreview={(t, framing) => startRetimeLoop(t, framing)}
              peaks={peaksForSong}
              waveformState={waveformState}
              onScrubStart={onScrubStart}
              onScrubEnd={onScrubEnd}
              hasLocalAudio={hasStoredAudio}
              title={song?.title ?? ''}
              artist={song?.artist ?? ''}
              sourceLanguage={song?.lyrics.sourceLanguage ?? 'ja'}
              onChangeLines={handleEditLines}
              onAutoAlign={() => beginAlignment('auto')}
              // Not gated on lyricsUntimed: the songs that most need re-timing
              // are the ones that already have (wrong) timings, and a partial
              // tap pass leaves timings behind — which used to hide the tool
              // that produced them.
              showTapSync={canPlayback}
              autoAlignSupported={canAutoAlign()}
              onTapSync={() => beginAlignment('tap')}
              onReplaceLyrics={() => setShowLyricsReimport(true)}
              onPausePlayback={pausePlayback}
              lineAlignmentQuality={song?.lyrics.lineAlignmentQuality}
              showAlignmentQuality={song?.lyrics.alignmentMode === 'auto'}
              needsMixedRealign={song ? needsMixedRealign(song.lyrics) : false}
              recoverableGapCount={recoverableGapCount}
              onRecoverGaps={handleRecoverGaps}
              recoveringGaps={recoveringGaps}
              recoverGapsStatus={recoverGapsStatus}
              alignmentConfidence={song?.lyrics.alignmentConfidence}
              accurateRealignReason={hasStoredAudio ? realignReason : null}
              onFixTiming={
                anchorTargets.length > 0 && canPlayback
                  ? () => { setMode('play'); goToLyricLine(anchorTargets[0]) }
                  : undefined
              }
              unplacedTranslations={song?.lyrics.unplacedTranslations}
              translationSource={song?.lyrics.translationSource}
            />
          )}
        </div>

        <PlayerControls
          mode={mode}
          playbackState={playbackState}
          position={position}
          duration={duration}
          progress={progress}
          speed={speed}
          speedPct={speedPct}
          volume={volume}
          volumePct={volumePct}
          onSpeedChange={(s) => {
            // YouTube honours only a fixed set of rates, so the store records
            // what was actually applied rather than what was asked for.
            if (isYouTube) setSpeed(ytRef.current?.setRate(s) ?? s)
            else { setSpeed(s); engine.setRate(s) }
          }}
          onVolumeChange={(v) => {
            setVolume(v)
            if (isYouTube) ytRef.current?.setVolume(v)
            else engine.setVolume(v)
          }}
          abLoop={abLoop}
          armingAB={armingAB}
          abLoopError={abLoopError}
          onTogglePlay={togglePlay}
          onSeek={(time) => { useLyricsStore.setState({ selectedLine: null }); seek(time) }}
          onToggleArm={toggleArm}
          onClearAB={() => setABLoop({ a: null, b: null })}
          showAbExport={localAudioPlayable && mode === 'play' && isValidABPair(abLoop.a, abLoop.b)}
          onExportAb={handleExportAbLoop}
          abExporting={abExporting}
          abExportError={abExportError}
          abExportCanIncludeSrt={abExportCanIncludeSrt}
          abExportIncludeSrt={abExportIncludeSrt}
          onAbExportIncludeSrtChange={setAbExportIncludeSrt}
          playlistEntries={playlistEntries}
          playlistActive={playlistActive}
          playlistIndex={playlistIndex}
          playlistRepeatCount={playlistRepeatCount}
          onPlaylistRepeatCountChange={setPlaylistRepeatCount}
          canSaveToPlaylist={isValidABPair(abLoop.a, abLoop.b)}
          onSaveToPlaylist={handleSaveToPlaylist}
          onTogglePlaylist={handleTogglePlaylist}
          onLoadPlaylistEntry={handleLoadPlaylistEntry}
          onMovePlaylistEntry={(from, to) => moveEntry(songId, from, to)}
          onRemovePlaylistEntry={(entryId) => removeEntry(songId, entryId)}
          onRenamePlaylistEntry={(entryId, label) => renameEntry(songId, entryId, label)}
          onClearPlaylist={() => clearPlaylist(songId)}
          showPlaylistExport={showPlaylistExport}
          onExportPlaylist={handleExportAbLoopPlaylist}
          playlistExporting={abExporting}
          playlistExportError={abExportError}
          headerSlot={
            isYouTube && ytVideoId ? (
              <YouTubePlaybackPanel
                ref={showYouTubeVideo ? ytRef : undefined}
                embedVisible={showYouTubeVideo}
                videoId={ytVideoId}
                startSeconds={currentSongId === songId ? position : 0}
                position={position}
                duration={duration}
                playbackState={playbackState}
                mode={mode}
                onError={onYouTubeError}
                onAttach={handleAttachLocalAudio}
                attaching={attachingAudio}
                attachError={attachAudioError || undefined}
              />
            ) : null
          }
        />
      </div>

      {showLyricsReimport && song && (
        <Overlay
          onClose={requestLyricsReimportClose}
          placement="fullscreen"
          label="Replace lyrics"
          // fullscreen's ROOT_CLASS is flex-col; these translate the old flex-row
          // centring (items-end sm:items-center on the row cross-axis, justify-center
          // on its main axis) into the column equivalent, so the panel still sits at
          // the bottom on mobile and centred from sm: up, horizontally centred always.
          backdropClassName="justify-end sm:justify-center items-center p-4"
        >
          {/* A sibling, not an ancestor, of the panel — so a click on the panel
              never reaches this and no stopPropagation is needed. Must stay
              aria-hidden: focusableWithin() would otherwise hand it initial
              focus ahead of the panel's own "Close" button. */}
          <button
            type="button"
            aria-label="Dismiss"
            aria-hidden="true"
            onClick={requestLyricsReimportClose}
            className="absolute inset-0 bg-black/60"
          />
          <div
            className="relative w-full max-w-md rounded-2xl bg-cinnabar-950 border border-cinnabar-800 p-4 max-h-[min(90dvh,32rem)] flex flex-col overflow-hidden"
          >
            {confirmLyricsReimportClose && (
              <ConfirmDialog
                title="Close lyric search?"
                message="Lyrics are still being fetched. Closing now will cancel the search."
                confirmLabel="Close"
                cancelLabel="Keep searching"
                onConfirm={confirmLyricsReimportCloseNow}
                onCancel={cancelLyricsReimportClose}
              />
            )}
            <div className="flex items-center justify-between mb-3 shrink-0">
              <h3 className="text-sm font-semibold text-white">Replace lyrics</h3>
              <button
                type="button"
                aria-label="Close"
                onClick={requestLyricsReimportClose}
                className="text-white/60 min-h-10 min-w-10 flex items-center justify-center hover:text-white/70"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
            <LyricsImportPanel
              title={song.title}
              artist={song.artist}
              videoId={ytVideoId}
              sourceLanguage={song.lyrics.sourceLanguage}
              durationSec={song.durationSec}
              onApply={handleReplaceLyrics}
              onCancel={requestLyricsReimportClose}
              onBusyChange={setLyricsReimportBusy}
              applyLabel="Replace lyrics"
            />
            </div>
          </div>
        </Overlay>
      )}

      {/* Overlay, NOT an early return: tap-through has to be rendered inside the
          main tree because that tree owns <YouTubePlayer>. Returning early
          unmounted the iframe and its position ticker, so the clock froze at
          0:00 and every tap on a YouTube song recorded the same timestamp. */}
      {pendingReplace && (
        <ConfirmDialog
          title="Replace lyrics?"
          message={pendingReplace.loss}
          confirmLabel="Replace"
          cancelLabel="Keep what I have"
          onConfirm={() => { void applyReplaceLyrics(pendingReplace.imported) }}
          onCancel={() => setPendingReplace(null)}
        />
      )}

      {song && alignMode === 'tap' && (
        <TapSyncEditor
          plainLines={song.lyrics.lines.map((l) => l.original)}
          translations={song.lyrics.lines.map((l) => l.translation)}
          audioPosition={() => position}
          onComplete={handleTapComplete}
          onCancel={() => setAlignMode(null)}
          isPlaying={playbackState === 'playing'}
          onTogglePlay={togglePlay}
          onSeek={seek}
          volume={volume}
          onVolumeChange={(v) => {
            setVolume(v)
            if (isYouTube) ytRef.current?.setVolume(v)
            else engine.setVolume(v)
          }}
          speed={speed}
          onSpeedChange={(s) => {
            // YouTube honours only a fixed set of rates, so the store records
            // what was actually applied rather than what was asked for.
            if (isYouTube) setSpeed(ytRef.current?.setRate(s) ?? s)
            else { setSpeed(s); engine.setRate(s) }
          }}
        />
      )}

      {song && alignMode === 'offset' && (
        <OffsetAlignScreen
          lineIndex={0}
          lineText={song.lyrics.lines[0]?.original}
          startSec={song.lyrics.lines[0]?.startTime ?? 0}
          peaks={peaksForSong}
          waveformState={waveformState}
          positionSec={position}
          onPreview={(t) => startRetimeLoop(t)}
          onCommit={(i, t, o) => { endRetimeLoop(); void applyDragOffset(i, t, o) }}
          onUseFullAlignment={() => { endRetimeLoop(); setAlignMode('auto') }}
          onKeepTimings={() => { endRetimeLoop(); setAlignMode(null) }}
        />
      )}

      {song && alignMode === 'auto' && (
        <Suspense fallback={
          <LoadingOverlay message="Loading AI…" detail="Preparing auto-align tools" />
        }>
          <AutoAlignFlow
            song={song}
            autoStart={autoAlignOnOpen}
            onComplete={(updated) => void applyAlignedSong(updated, { closeFlow: false })}
            onClose={() => setAlignMode(null)}
          />
        </Suspense>
      )}

    </div>
  )
}
