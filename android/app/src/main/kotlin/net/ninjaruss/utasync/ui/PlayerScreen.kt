package net.ninjaruss.utasync.ui

import android.os.Bundle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import net.ninjaruss.utasync.UtasyncApplication
import net.ninjaruss.utasync.align.activeLineIndex
import net.ninjaruss.utasync.align.pastEndLines
import net.ninjaruss.utasync.align.writeLrc
import net.ninjaruss.utasync.data.*
import net.ninjaruss.utasync.playback.LineRepeatMap
import net.ninjaruss.utasync.playback.PlayerConnection
import net.ninjaruss.utasync.playback.PracticeRange
import net.ninjaruss.utasync.playback.PracticeSession

@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun PlayerScreen(songId: Long, dao: SongDao, onBack: () -> Unit) {
    val context = LocalContext.current
    val app = context.applicationContext as UtasyncApplication
    val song by dao.observeSong(songId).collectAsStateWithLifecycle(initialValue = null)
    val lines by dao.observeLines(songId).collectAsStateWithLifecycle(initialValue = emptyList())
    val anchors by dao.observeAnchors(songId).collectAsStateWithLifecycle(initialValue = emptyList())
    val practiceDao = app.database.practiceDao()
    val savedPassage by practiceDao.observePassage(songId).collectAsStateWithLifecycle(initialValue = null)
    val starts = remember(lines, anchors) { resolveStarts(lines, anchors) }
    val pinned = remember(anchors) { anchors.filter { it.source == "user" }.map { it.lineIndex }.toSet() }
    val prefs = remember { PlayerPreferences(context) }
    var focus by remember { mutableStateOf(prefs.focus) }
    var passageFocus by rememberSaveable(songId) { mutableStateOf(prefs.passageFocus(songId)) }
    var lyricsHidden by rememberSaveable(songId) { mutableStateOf(false) }
    var manualHintSeen by remember { mutableStateOf(prefs.manualHintSeen) }
    var swipeHintDismissed by remember { mutableStateOf(prefs.swipeHintDismissed) }
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var controller by remember { mutableStateOf<MediaController?>(null) }
    var positionMs by remember { mutableLongStateOf(0) }
    var durationMs by remember { mutableLongStateOf(0) }
    var playing by remember { mutableStateOf(false) }
    var ended by remember { mutableStateOf(false) }
    var range by remember { mutableStateOf<PracticeRange?>(null) }
    var waiting by remember { mutableStateOf(false) }
    var playbackError by remember { mutableStateOf<String?>(null) }
    var menuOpen by remember { mutableStateOf(false) }
    var repeatOpen by remember { mutableStateOf(false) }
    var manualCursor by rememberSaveable(songId) { mutableIntStateOf(0) }
    var manualSheet by rememberSaveable(songId) { mutableStateOf<String?>(null) }
    var speed by remember { mutableStateOf(1f) }
    var speedMenuOpen by remember { mutableStateOf(false) }
    var scrubFraction by remember { mutableStateOf<Float?>(null) }
    var editing by rememberSaveable { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var editorPosition by rememberSaveable { mutableLongStateOf(0) }
    var taskRange by rememberSaveable { mutableStateOf<Bundle?>(null) }
    var taskGeneration by rememberSaveable { mutableStateOf<String?>(null) }
    var taskSuspended by rememberSaveable { mutableStateOf(false) }
    var nudging by rememberSaveable { mutableStateOf<Int?>(null) }
    var tapping by rememberSaveable { mutableStateOf(false) }
    var scopedTapping by rememberSaveable { mutableStateOf(false) }
    var sourcing by rememberSaveable { mutableStateOf(false) }
    var settingsOpen by rememberSaveable { mutableStateOf(false) }
    var fixing by rememberSaveable { mutableStateOf(false) }
    val fixes = remember { LineFixSession() }
    var fixCount by remember { mutableIntStateOf(0) }
    var lastShiftMs by remember { mutableLongStateOf(0) }
    var shiftNotice by remember { mutableStateOf<String?>(null) }
    val correcting = nudging != null || tapping || sourcing || fixing || editing || settingsOpen

    DisposableEffect(Unit) {
        val connection = PlayerConnection(context)
        connection.connect { controller = it }
        onDispose { connection.release() }
    }
    LaunchedEffect(controller, song?.audioUri) {
        val c = controller ?: return@LaunchedEffect
        val s = song ?: return@LaunchedEffect
        if (c.currentMediaItem?.mediaId != s.id.toString()) {
            c.setMediaItem(MediaItem.Builder().setMediaId(s.id.toString()).setUri(s.audioUri)
                .setMediaMetadata(MediaMetadata.Builder().setTitle(s.title).setArtist(s.artist).build()).build())
            c.prepare()
        }
    }
    LaunchedEffect(controller) {
        val c = controller ?: return@LaunchedEffect
        while (true) {
            withFrameNanos { }
            positionMs = c.currentPosition
            durationMs = c.duration.coerceAtLeast(0)
            playing = c.isPlaying
            ended = c.playbackState == Player.STATE_ENDED
            speed = c.playbackParameters.speed
            range = PracticeSession.range(c)?.takeIf { it.mediaId == songId.toString() }
            waiting = c.sessionExtras.getBoolean(PracticeSession.WAITING)
        }
    }
    DisposableEffect(controller) {
        val c = controller
        val listener = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) { playbackError = playbackErrorMessage(error.errorCode) }
            override fun onPlaybackStateChanged(state: Int) { if (state == Player.STATE_READY) playbackError = null }
        }
        c?.addListener(listener)
        c?.playerError?.let { playbackError = playbackErrorMessage(it.errorCode) }
        onDispose { c?.removeListener(listener) }
    }
    LaunchedEffect(song?.audioUri) { playbackError = null }
    val totalMs = durationMs.takeIf { it > 0 } ?: song?.durationMs ?: 0L
    val validSaved = remember(savedPassage, song, lines, totalMs) {
        song?.let { s -> savedPassage?.takeIf { it.matches(s, lines) && validPassageRange(it.startMs, it.endMs, totalMs) } }
    }
    val passage = validSaved?.takeIf { range?.kind == "passage" && range?.startMs == it.startMs && range?.endMs == it.endMs }
    val positions = remember(passage, lines) { passage?.positions(lines) ?: lines.indices.toList() }
    val readiness = readinessOf(song?.prepareState ?: PrepareState.PENDING, lines.size, starts.count { it != null })
    val timed = if (passage == null) readiness == Readiness.SINGABLE else passage.canFollow(lines, starts, anchors)
    val effectiveFocus = if (passage != null) passageFocus ?: (timed && focus) else focus
    LaunchedEffect(passage?.firstLineIndex, passage?.lastLineIndex, passage?.startMs, passage?.endMs) { lyricsHidden = false }
    KeepPracticeScreenAwake((playing || waiting) && !correcting)
    LaunchedEffect(controller, lines, starts, readiness, durationMs) {
        if (durationMs > 0) PracticeSession.setLines(controller, LineRepeatMap(songId.toString(),
            if (readiness == Readiness.SINGABLE) starts.filterNotNull() else emptyList(),
            if (readiness == Readiness.SINGABLE) lines.map { it.lineIndex } else emptyList(), prefs.gapMs))
    }
    val active = if (timed && !ended && (passage == null || positionMs in passage.startMs until passage.endMs))
        activeLineIndex(starts, positionMs).takeIf { it in positions } ?: -1 else -1
    val idleCursor = if (positionMs >= (starts.getOrNull(positions.lastOrNull() ?: -1) ?: Long.MAX_VALUE))
        positions.lastOrNull() ?: 0 else positions.firstOrNull() ?: 0
    val cursor = if (timed) active.takeIf { it >= 0 } ?: idleCursor
        else manualCursor.coerceIn(positions.firstOrNull() ?: 0, positions.lastOrNull() ?: 0)
    LaunchedEffect(lines) {
        if (lines.isNotEmpty()) {
            val fingerprint = lyricsFingerprint(lines)
            if (manualSheet != null && manualSheet != fingerprint) manualCursor = positions.firstOrNull() ?: 0
            manualSheet = fingerprint
        }
    }
    // Replacing text must never silently attach a saved selection to different words.
    LaunchedEffect(validSaved, savedPassage, lines, song, range?.kind) {
        if (song != null && lines.isNotEmpty() && savedPassage != null && validSaved == null && range?.kind == "passage") {
            controller?.pause(); PracticeSession.configure(controller, null)
            snackbar.showSnackbar("Passage changed. Choose its words and audio again.")
        }
    }
    LaunchedEffect(correcting, controller) {
        val c = controller ?: return@LaunchedEffect
        if (correcting && !taskSuspended) {
            taskRange = PracticeSession.range(c)?.toBundle()
            taskGeneration = c.sessionExtras.getString(PracticeSession.GENERATION)
            taskSuspended = true
            c.pause(); PracticeSession.configure(c, null)
        } else if (!correcting && taskSuspended) {
            val previous = taskRange?.let(PracticeRange::fromBundle)
            if (taskGeneration == c.sessionExtras.getString(PracticeSession.GENERATION) &&
                (previous?.kind != "passage" || validSaved != null)) PracticeSession.configure(c, previous)
            c.pause()
            taskRange = null; taskSuspended = false
        }
    }
    fun choosePassage() {
        if (lines.isEmpty() || song == null) return
        menuOpen = false; repeatOpen = false
        editorPosition = controller?.currentPosition ?: positionMs
        editing = true
    }
    fun resumePassage(p: PracticePassage) {
        scope.launch {
            controller?.pause()
            val configured = PracticeSession.configure(controller, PracticeRange(songId.toString(), p.startMs, p.endMs,
                gapMs = prefs.gapMs, firstLine = p.firstLineIndex, lastLine = p.lastLineIndex))
            if (configured) { controller?.seekTo(p.startMs); manualCursor = p.positions(lines).first() }
            else snackbar.showSnackbar("Audio is not ready. Try playback again.")
        }
    }
    fun repeatLine(index: Int) {
        val r = repeatRange(starts, index, totalMs)
        scope.launch {
            PracticeSession.configure(controller, r.takeUnless { it.isEmpty() }?.let {
                PracticeRange(songId.toString(), it.first, it.last, gapMs = prefs.gapMs, kind = "line", firstLine = lines[index].lineIndex)
            })
        }
    }
    fun seek(to: Long) {
        scope.launch {
            if (range?.kind == "line" && range?.repeat == true) {
                val index = activeLineIndex(starts, to)
                val r = repeatRange(starts, index, totalMs)
                PracticeSession.configure(controller, r.takeUnless { it.isEmpty() }?.let {
                    PracticeRange(songId.toString(), it.first, it.last, kind = "line", gapMs = prefs.gapMs,
                        firstLine = lines[index].lineIndex)
                })
            }
            controller?.seekTo(to)
        }
    }
    /** Re-times one line to wherever playback is now, remembering what it had. */
    fun fixLine(index: Int) {
        val c = controller ?: return
        val at = c.currentPosition
        scope.launch {
            val previous = dao.anchors(songId).firstOrNull { it.lineIndex == index }
            fixes.record(index, previous)
            fixCount = fixes.count
            dao.upsertUser(AnchorEntity(songId = songId, lineIndex = index, timeMs = at, source = "user"))
        }
    }

    /** Puts back exactly what the last fixed line had, including having had nothing. */
    fun undoFix() {
        val last = fixes.undoLast() ?: return
        fixCount = fixes.count
        scope.launch {
            val previous = last.previous
            when {
                previous == null -> dao.deleteAnchor(songId, last.lineIndex)
                previous.source == "user" -> dao.upsertUser(previous)
                // upsertAuto refuses to overwrite a user pin, and the fix being undone is one,
                // so the fix has to go before the automatic time can come back.
                else -> {
                    dao.deleteAnchor(songId, last.lineIndex)
                    dao.upsertAuto(previous)
                }
            }
        }
    }

    /**
     * Moves every computed line so the one playing starts now. L71 measured why: a draft
     * wrong by a constant lag cost 63 separate taps when 21 of them were one adjustment.
     * Pins are left where they are — the user placed them against this audio, so they are
     * already right, and resolveStarts reconciles the two.
     */
    fun shiftAllToHere() {
        val c = controller ?: return
        val from = starts.getOrNull(active) ?: return
        val delta = c.currentPosition - from
        scope.launch {
            val applied = effectiveShift(lines, delta)
            if (applied != 0L) dao.replaceLines(songId, shiftLines(lines, delta))
            lastShiftMs = applied
            shiftNotice = shiftAllNotice(applied)
        }
    }

    /** Puts the whole song back by the exact amount the last shift moved it. */
    fun undoShift() {
        val back = lastShiftMs
        if (back == 0L) return
        scope.launch {
            dao.replaceLines(songId, shiftLines(lines, -back))
            lastShiftMs = 0
            shiftNotice = null
        }
    }

    val exportLrc = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/plain")) { uri ->
        if (uri != null) {
            val export = writeLrc(starts.zip(lines.map { it.text }))
            scope.launch {
                // Nothing to write is not an export: a song with no timed line would otherwise
                // leave a zero-byte file behind and be told "Exported".
                val writeFailed = export.text.isNotEmpty() && runCatching {
                    withContext(Dispatchers.IO) {
                        context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(export.text.toByteArray()) }
                    }
                }.isFailure
                snackbar.showSnackbar(exportMessage(export, writeFailed))
            }
        }
    }


    val readingSetting = remember { ReadingSetting(context) }
    var readingMode by remember { mutableStateOf(readingSetting.mode) }
    LaunchedEffect(settingsOpen) { if (!settingsOpen) readingMode = readingSetting.mode }
    val wordsCache = remember(app, readingMode) { LineWordsCache({ app.analyzer() }, readingMode) }
    var studyWordIndex by rememberSaveable(songId) { mutableStateOf<Int?>(null) }
    var sheetText by rememberSaveable(songId) { mutableStateOf<String?>(null) }
    var studyRestoreBundle by rememberSaveable(songId) { mutableStateOf<Bundle?>(null) }
    val studyRestore = studyRestoreBundle?.let(PracticeRange::fromBundle)
    var studyPreview by rememberSaveable(songId) { mutableStateOf(false) }
    var studyGeneration by rememberSaveable(songId) { mutableStateOf<String?>(null) }
    var studyCanResume by rememberSaveable(songId) { mutableStateOf(false) }
    var sheetLineIndex by rememberSaveable(songId) { mutableStateOf<Int?>(null) }
    val currentLine = lines.getOrNull(cursor)
    val currentWords = rememberLineWords(wordsCache, currentLine?.lineIndex ?: -1, currentLine?.text ?: "")
    val sheetLine = sheetLineFor(sheetLineIndex, lines)?.takeIf { it.text == sheetText }
    val sheetWords = rememberLineWords(wordsCache, sheetLine?.lineIndex ?: -1, sheetLine?.text ?: "")
    fun openStudy(index: Int, word: Int?) {
        val line = lines.getOrNull(index) ?: return
        studyCanResume = controller?.playWhenReady == true || waiting
        menuOpen = false; controller?.pause()
        sheetLineIndex = line.lineIndex; sheetText = line.text; studyWordIndex = word
        studyRestoreBundle = PracticeSession.range(controller)?.toBundle(); studyPreview = false
        studyGeneration = controller?.sessionExtras?.getString(PracticeSession.GENERATION)
    }
    fun closeStudy() {
        controller?.pause()
        if (studyPreview && studyGeneration == controller?.sessionExtras?.getString(PracticeSession.GENERATION))
            PracticeSession.set(controller, studyRestore)
        sheetLineIndex = null; sheetText = null; studyPreview = false; studyCanResume = false
    }
    fun resumeStudy() {
        val c = controller ?: return
        val captured = sheetLineIndex ?: return
        val text = sheetText
        val generation = studyGeneration
        if (!studyCanResume || c.currentMediaItem?.mediaId != songId.toString() ||
            generation != c.sessionExtras.getString(PracticeSession.GENERATION)) return
        val restore = studyRestore
        val preview = studyPreview
        scope.launch {
            c.pause()
            if (preview && !PracticeSession.configure(c, restore)) {
                snackbar.showSnackbar("Could not restore practice. Close word study and try playback again.")
                return@launch
            }
            // Back, a replaced sheet, or another song can cancel an outstanding restore.
            if (!studyCanResume || sheetLineIndex != captured || sheetText != text ||
                c.currentMediaItem?.mediaId != songId.toString() ||
                generation != c.sessionExtras.getString(PracticeSession.GENERATION)) return@launch
            sheetLineIndex = null; sheetText = null; studyPreview = false; studyCanResume = false
            c.play()
        }
    }
    LaunchedEffect(sheetLineIndex, sheetLine) { if (sheetLineIndex != null && sheetLine == null) closeStudy() }
    fun inspectWords() { openStudy(cursor, null) }
    fun toggleRepeat() {
        if (range != null || timed && active >= 0) PracticeSession.toggle(controller)
        else repeatOpen = true
    }
    fun timePassage() { menuOpen = false; repeatOpen = false; scopedTapping = passage != null; tapping = true }
    fun navigateLine(index: Int) {
        if (fixing) fixLine(index)
        else if (!timed) { manualCursor = index; manualHintSeen = true; prefs.manualHintSeen = true }
        else starts.getOrNull(index)?.let { seek(it) }
    }
    fun stepLine(delta: Int): Boolean {
        if (correcting || lyricsHidden || sheetLineIndex != null) return false
        val next = adjacentLyricPosition(positions.filter { lines[it].text.isNotBlank() },
            if (timed) active.takeIf { it >= 0 } else cursor, starts, positionMs, delta) ?: return false
        navigateLine(next)
        return true
    }

    if (editing && song != null && lines.isNotEmpty()) {
        PassageEditor(song!!, lines, starts, savedPassage, controller, positionMs, totalMs, playing, cursor, saving,
            onCancel = { scope.launch { controller?.pause(); PracticeSession.configure(controller, null); controller?.seekTo(editorPosition); editing = false } },
            onSave = { p ->
                saving = true
                scope.launch {
                    try {
                        val previous = savedPassage
                        practiceDao.savePassage(p)
                        taskRange = null; taskSuspended = false
                        editing = false; resumePassage(p)
                        val result = snackbar.showSnackbar("Passage saved", if (previous != null) "Undo" else null)
                        if (result == SnackbarResult.ActionPerformed && previous != null) {
                            controller?.pause(); PracticeSession.configure(controller, null); practiceDao.savePassage(previous)
                        }
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { snackbar.showSnackbar("Could not save the passage. Try again.") }
                    finally { saving = false }
                }
            })
        return
    }
    nudging?.let { index ->
        BackHandler { nudging = null }
        NudgeScreen(songId, index, dao, controller, onDone = { nudging = null })
        return
    }
    if (tapping) {
        BackHandler { tapping = false }
        val selected = validSaved?.takeIf { scopedTapping }
        TapAlongScreen(songId, dao, controller, onDone = { tapping = false },
            selectedPositions = selected?.positions(lines), rangeStartMs = selected?.startMs, rangeEndMs = selected?.endMs)
        return
    }
    if (settingsOpen) { BackHandler { settingsOpen = false }; SettingsScreen { settingsOpen = false }; return }
    if (sourcing) {
        BackHandler { sourcing = false }
        LyricsSourceScreen(songId, dao, app.lrclib, onDone = { sourcing = false })
        return
    }
    BackHandler(fixing) { fixing = false }
    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            PlayerHeader(title = {
                Column {
                    Text(song?.title ?: "", maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.basicMarquee())
                    if (lines.isNotEmpty() && !timed) Text("Untimed lyrics", style = MaterialTheme.typography.labelMedium)
                }
            }, onBack = { if (fixing) fixing = false else onBack() },
                onLyrics = { menuOpen = true }, fixing = fixing, onDone = { fixing = false })
        },
        bottomBar = {
            Surface(tonalElevation = 0.dp) {
                Column(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).padding(horizontal = 24.dp, vertical = 8.dp)) {
                    if (ended && range?.repeat != true) Text("Song finished", style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.align(Alignment.CenterHorizontally))
                    if (passage != null) Row(Modifier.align(Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = { if (waiting) controller?.play() else repeatOpen = true }, modifier = Modifier.weight(1f)) {
                        Text(if (waiting) "Skip gap" else "Passage · lines ${passage.firstLineIndex + 1}–${passage.lastLineIndex + 1} ▾")
                        }
                        TextButton(onClick = { lyricsHidden = !lyricsHidden }) { Text(if (lyricsHidden) "Reveal lyrics" else "Hide lyrics") }
                    }
                    else if (range?.kind in listOf("line", "song")) TextButton(onClick = { repeatOpen = true }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                        Text(if (range?.kind == "line") "Line ${(range?.firstLine ?: 0) + 1} ▾" else "Whole song ▾")
                    }
                    else if (savedPassage != null) TextButton(onClick = { if (validSaved != null) resumePassage(validSaved) else choosePassage() },
                        modifier = Modifier.align(Alignment.CenterHorizontally)) {
                        Text(if (validSaved != null) "Resume passage" else "Update saved passage")
                    }
                    val from = passage?.startMs ?: 0L
                    val until = passage?.endMs ?: totalMs
                    val length = until - from
                    val shown = scrubFraction?.let { from + seekTargetMs(it, length) } ?: positionMs
                    PracticeSeekBar(value = scrubFraction ?: seekFraction(positionMs - from, length),
                        onValueChange = { scrubFraction = it }, onValueChangeFinished = {
                            seek(from + seekTargetMs(scrubFraction ?: 0f, length)); scrubFraction = null
                        }, enabled = length > 0 && controller != null)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(formatPlaybackTime(shown), style = MaterialTheme.typography.labelMedium)
                        Text(if (until > 0) formatPlaybackTime(until) else UNKNOWN_PLAYBACK_TIME, style = MaterialTheme.typography.labelMedium)
                    }
                    Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                        verticalAlignment = Alignment.CenterVertically) {
                        SeekFiveButton(false, length > 0 && controller != null) { seek((positionMs - 5000).coerceAtLeast(from)) }
                        FilledIconButton(onClick = { controller?.run { if (playing || waiting) pause() else play() } },
                            enabled = controller != null, modifier = Modifier.size(56.dp)) {
                            Icon(if (playing || waiting) PauseIcon else Icons.Filled.PlayArrow, if (playing || waiting) "Pause" else if (ended) "Replay song" else "Play", Modifier.size(32.dp))
                        }
                        SeekFiveButton(true, length > 0 && controller != null) { seek((positionMs + 5000).coerceAtMost(until)) }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            TextButton(onClick = { toggleRepeat() }, enabled = totalMs > 0 && !correcting) {
                                Text(if (range?.repeat == true) "Repeat on" else if (range != null) "Repeat off" else "Repeat")
                            }
                        }
                        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                            TextButton(onClick = { speedMenuOpen = true }) { Text("Speed · ${speed}×") }
                            DropdownMenu(speedMenuOpen, { speedMenuOpen = false }) {
                                SPEEDS.forEach { value -> DropdownMenuItem(text = { Text("${value}×") }, modifier = Modifier.semantics { selected = speed == value }, onClick = {
                                    controller?.setPlaybackSpeed(value); speedMenuOpen = false
                                }) }
                            }
                        }
                    }
                }
            }
        },
    ) { padding ->
        if (menuOpen) LyricsControlsSheet(effectiveFocus, readingMode, lines.isNotEmpty(), !lyricsHidden && !currentWords.isNullOrEmpty(),
            onFocus = { if (passage != null) { passageFocus = it; prefs.setPassageFocus(songId, it) } else { focus = it; prefs.focus = it } }, onReading = { readingMode = it; readingSetting.mode = it },
            onPractice = { choosePassage() }, onWords = { inspectWords() },
            onSource = { menuOpen = false; sourcing = true }, onTap = { menuOpen = false; scopedTapping = false; tapping = true },
            onFix = { menuOpen = false; fixing = true }, onExport = { menuOpen = false; exportLrc.launch("${song?.title ?: "lyrics"}.lrc") },
            onSettings = { menuOpen = false; settingsOpen = true }, onClose = { menuOpen = false })
        if (repeatOpen) RepeatControlsSheet(range, !timed, timed && active >= 0, savedPassage != null, totalMs > 0,
            onRange = { prefs.gapMs = it.gapMs; scope.launch { PracticeSession.configure(controller, it) } },
            onRepeatLine = { repeatOpen = false; repeatLine(cursor) },
            onRepeatSong = { repeatOpen = false; scope.launch { PracticeSession.configure(controller,
                PracticeRange(songId.toString(), 0, totalMs, kind = "song", gapMs = prefs.gapMs)) } }, onChoose = { choosePassage() },
            onResume = { repeatOpen = false; validSaved?.let { resumePassage(it) } ?: choosePassage() },
            onFirstLine = { manualCursor = positions.firstOrNull() ?: 0; repeatOpen = false }, onTime = { timePassage() },
            onStop = {
                val continueAfterGap = waiting
                repeatOpen = false
                scope.launch { PracticeSession.configure(controller, null); if (continueAfterGap) controller?.play() }
            },
            onForget = { repeatOpen = false; scope.launch { controller?.pause(); PracticeSession.configure(controller, null); practiceDao.deletePassage(songId) } },
            onClose = { repeatOpen = false })
        if (sheetLine != null && !sheetWords.isNullOrEmpty()) {
            val index = lines.indexOf(sheetLine)
            val lineRange = repeatRange(starts, index, totalMs).takeUnless { it.isEmpty() || (index < lines.lastIndex && starts.getOrNull(index + 1) == null) }
            val replayRange = lineRange?.let { PracticeRange(songId.toString(), it.first, it.last, repeat = false, kind = "study") }
                ?: studyRestore?.takeIf { it.kind == "passage" }?.copy(repeat = false, kind = "study")
            LineStudySheet(sheetWords, studyWordIndex, onWord = { studyWordIndex = it },
                replayLabel = replayRange?.let { if (lineRange != null) "Replay line" else "Replay passage" },
                onReplay = { scope.launch {
                    controller?.pause()
                    if (PracticeSession.configure(controller, replayRange)) {
                        studyPreview = true; controller?.seekTo(replayRange!!.startMs); controller?.play()
                    }
                } }, onClose = { closeStudy() }, onResume = if (studyCanResume) ({ resumeStudy() }) else null)
        }
        Column(Modifier.fillMaxSize().padding(padding)) {
            playbackError?.let { message ->
                Row(Modifier.fillMaxWidth().padding(24.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(message, color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                    TextButton(onClick = { playbackError = null; controller?.prepare() }) { Text("Try again") }
                }
            }
            if (lines.isEmpty()) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(emptyPlayerMessage(readiness), Modifier.padding(24.dp))
                        emptyPlayerAction(readiness)?.let { label -> Button(onClick = { sourcing = true }) { Text(label) } }
                    }
                }
            } else {
                if (!lyricsHidden && !fixing && !swipeHintDismissed) Row(Modifier.fillMaxWidth().padding(start = 24.dp, end = 12.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Text("Swipe left for next line · right for previous", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                    TextButton(onClick = {
                        swipeHintDismissed = true; prefs.swipeHintDismissed = true
                        manualHintSeen = true; prefs.manualHintSeen = true
                    }) { Text("Got it") }
                }
                else if (!lyricsHidden && !timed && effectiveFocus && !manualHintSeen) Text("Tap a nearby line to move through the words. This does not seek the audio.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
                if (fixing) {
                    Text(shiftNotice ?: fixTimingHint(fixCount), Modifier.padding(horizontal = 24.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                        TextButton(onClick = { undoFix() }, enabled = fixCount > 0) { Text("Undo") }
                        TextButton(onClick = { shiftAllToHere() }, enabled = starts.getOrNull(active) != null) { Text("Shift all to here") }
                        TextButton(onClick = { undoShift() }, enabled = lastShiftMs != 0L) { Text("Undo shift") }
                    }
                }
                pastEndLines(starts.filterNotNull(), totalMs)?.let {
                    Text(pastEndWarning(it), color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
                }
                Box(Modifier.weight(1f)) {
                    if (lyricsHidden) Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("Try this passage from memory", style = MaterialTheme.typography.titleLarge)
                        TextButton(onClick = { lyricsHidden = false }) { Text("Reveal lyrics") }
                    } else FocusLyrics(lines, positions, cursor, active, effectiveFocus, timed, fixing, pinned, starts, wordsCache,
                        onLine = { navigateLine(it) }, onNudge = { nudging = it }, onTime = { timePassage() },
                        onWord = { index, word -> openStudy(index, word) }, onStep = { stepLine(it) },
                        swipesEnabled = !correcting && sheetLineIndex == null)
                }
            }
        }
    }
}

/**
 * The line the words sheet is showing: the one captured when it opened, looked up by **line
 * index** rather than by position in [lines].
 *
 * Two things fall out of that, and both are the point:
 * - The playhead is not an input. The sheet is read while the song plays on, so a sheet that
 *   tracked the active line would re-fill itself under the reader and empty on an instrumental
 *   break. It holds its line until it is closed.
 * - A line that is no longer in the song returns null, which closes the sheet. That is the
 *   replaced-lyric-sheet case (spec 7 item 7): the captured index may now name different text, or
 *   nothing at all, and showing the old words against the new line would be worse than closing.
 */
internal fun sheetLineFor(captured: Int?, lines: List<LineEntity>): LineEntity? =
    captured?.let { index -> lines.firstOrNull { it.lineIndex == index } }

/** Speed choices. A judgement, not a measurement: see ledger L47. */
private val SPEEDS = listOf(0.5f, 0.75f, 1f)
