package net.ninjaruss.utasync.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.media3.session.MediaController
import kotlinx.coroutines.launch
import net.ninjaruss.utasync.data.*
import net.ninjaruss.utasync.playback.PracticeRange
import net.ninjaruss.utasync.playback.PracticeSession

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun PassageEditor(
    song: SongEntity, lines: List<LineEntity>, starts: List<Long?>, saved: PracticePassage?,
    controller: MediaController?, positionMs: Long, durationMs: Long, playing: Boolean,
    initialLine: Int, saving: Boolean, onSave: (PracticePassage) -> Unit, onCancel: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val initialFirst = lines.indexOfFirst { it.lineIndex == saved?.firstLineIndex }.takeIf { it >= 0 } ?: initialLine.coerceIn(lines.indices)
    val initialLast = lines.indexOfFirst { it.lineIndex == saved?.lastLineIndex }.takeIf { it >= initialFirst } ?: initialFirst
    var first by rememberSaveable { mutableIntStateOf(initialFirst) }
    var last by rememberSaveable { mutableIntStateOf(initialLast) }
    var edge by rememberSaveable { mutableStateOf<Int?>(null) }
    var audioStep by rememberSaveable { mutableStateOf(false) }
    val fingerprint = remember(lines) { lyricsFingerprint(lines) }
    val originalFingerprint = rememberSaveable { fingerprint }
    val changedSheet = fingerprint != originalFingerprint
    val initialA = saved?.takeIf { it.audioUriSnapshot == song.audioUri }?.startMs
    val initialB = saved?.takeIf { it.audioUriSnapshot == song.audioUri }?.endMs
    var a by rememberSaveable { mutableStateOf(passageTimeText(initialA)) }
    var b by rememberSaveable { mutableStateOf(passageTimeText(initialB)) }
    var confirmDiscard by remember { mutableStateOf(false) }
    var startMenu by remember { mutableStateOf(false) }
    var endMenu by remember { mutableStateOf(false) }
    var previewError by remember { mutableStateOf(false) }
    val dirty = first != initialFirst || last != initialLast || a != passageTimeText(initialA) || b != passageTimeText(initialB)
    val aMs = parsePassageTime(a); val bMs = parsePassageTime(b)
    val audioReady = controller != null && controller.duration > 0 && controller.playerError == null
    val valid = !changedSheet && validPassageRange(aMs, bMs, durationMs) && audioReady

    fun pausePreview() { controller?.pause(); PracticeSession.set(controller, null) }
    fun back() {
        if (saving) return
        pausePreview()
        if (audioStep) audioStep = false
        else if (dirty) confirmDiscard = true else onCancel()
    }
    BackHandler { back() }
    if (confirmDiscard) AlertDialog(onDismissRequest = { confirmDiscard = false },
        title = { Text("Discard passage changes?") },
        confirmButton = { TextButton(onClick = onCancel) { Text("Discard changes") } },
        dismissButton = { TextButton(onClick = { confirmDiscard = false }) { Text("Keep editing") } })

    Scaffold(
        topBar = { TopAppBar(title = { Text(if (audioStep) "Choose audio" else "Choose words") },
            navigationIcon = { IconButton(onClick = { back() }, enabled = !saving) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") } }) },
        bottomBar = {
            Column(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).padding(24.dp)) {
                if (audioStep) Button(enabled = valid && !saving, modifier = Modifier.fillMaxWidth(), onClick = {
                    pausePreview()
                    onSave(PracticePassage(song.id, lines[first].lineIndex, lines[last].lineIndex,
                        aMs!!, bMs!!, fingerprint, song.audioUri))
                }) { Text(if (saving) "Saving…" else "Save and practice") }
                else Button(enabled = !changedSheet, modifier = Modifier.fillMaxWidth(), onClick = {
                    if (a.isBlank()) a = passageTimeText(starts.getOrNull(first))
                    if (b.isBlank() && starts.any { it != null }) b = passageTimeText(if (last == lines.lastIndex) durationMs.takeIf { it > 0 } else starts.getOrNull(last + 1))
                    audioStep = true
                }) { Text("Continue") }
            }
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            if (changedSheet) Text("Lyrics changed. Go back and choose the words again.", color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(24.dp))
            if (!audioStep) {
                Text("Select the first and last line you want to practice.", Modifier.padding(horizontal = 24.dp, vertical = 12.dp))
                Row(Modifier.padding(horizontal = 12.dp)) {
                    Box {
                        TextButton(onClick = { startMenu = true }) { Text("Start line ${first + 1} ▾") }
                        DropdownMenu(startMenu, { startMenu = false }) {
                            lines.indices.forEach { i -> DropdownMenuItem(text = { Text("Line ${i + 1}") }, onClick = {
                                first = i; if (last < first) last = first; startMenu = false
                            }) }
                        }
                    }
                    Box {
                        TextButton(onClick = { endMenu = true }) { Text("End line ${last + 1} ▾") }
                        DropdownMenu(endMenu, { endMenu = false }) {
                            lines.indices.forEach { i -> DropdownMenuItem(text = { Text("Line ${i + 1}") }, onClick = {
                                last = i; if (first > last) first = last; endMenu = false
                            }) }
                        }
                    }
                }
                LazyColumn(Modifier.weight(1f)) {
                    itemsIndexed(lines) { i, lyric ->
                        Row(Modifier.fillMaxWidth().background(if (i in first..last) MaterialTheme.colorScheme.surfaceContainerLow else Color.Transparent)
                            .semantics { selected = i in first..last }.clickable {
                                val anchor = edge
                                if (anchor == null) { edge = i; first = i; last = i }
                                else { first = minOf(i, anchor); last = maxOf(i, anchor); edge = null }
                            }.padding(horizontal = 24.dp, vertical = 16.dp)) {
                            Text("${i + 1}", style = MaterialTheme.typography.labelMedium, modifier = Modifier.width(36.dp))
                            Text(lyric.text, style = MaterialTheme.typography.titleMedium)
                        }
                    }
                }
            } else {
                Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Lines ${first + 1}–${last + 1}", style = MaterialTheme.typography.labelMedium)
                        TextButton(onClick = { pausePreview(); audioStep = false }) { Text("Edit") }
                    }
                    lines.subList(first.coerceAtMost(lines.lastIndex), (last + 1).coerceAtMost(lines.size)).forEach {
                        Text(it.text, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 6.dp))
                    }
                    Text("Mark where this passage starts and ends.", Modifier.padding(top = 24.dp, bottom = 12.dp))
                    // Two independent native editable fields; one boundary never guesses the other.
                    val fieldWidth = 144.dp * LocalDensity.current.fontScale
                    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.width(fieldWidth)) {
                            TextField(a, { pausePreview(); a = it }, label = { Text("Start") }, placeholder = { Text("0:00.000") },
                                singleLine = true, modifier = Modifier.fillMaxWidth(), colors = TextFieldDefaults.colors(
                                    focusedContainerColor = Color.Transparent, unfocusedContainerColor = Color.Transparent))
                            TextButton(onClick = { a = passageTimeText(controller?.currentPosition) }) { Text("Set start here") }
                        }
                        Column(Modifier.width(fieldWidth)) {
                            TextField(b, { pausePreview(); b = it }, label = { Text("End") }, placeholder = { Text("0:00.000") },
                                singleLine = true, modifier = Modifier.fillMaxWidth(), colors = TextFieldDefaults.colors(
                                    focusedContainerColor = Color.Transparent, unfocusedContainerColor = Color.Transparent))
                            TextButton(onClick = { b = passageTimeText(controller?.currentPosition) }) { Text("Set end here") }
                        }
                    }
                    PracticeSeekBar(value = seekFraction(positionMs, durationMs), onValueChange = {
                        pausePreview(); controller?.seekTo(seekTargetMs(it, durationMs))
                    }, enabled = durationMs > 0)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(formatPlaybackTime(positionMs), style = MaterialTheme.typography.labelMedium)
                        Text(if (durationMs > 0) formatPlaybackTime(durationMs) else UNKNOWN_PLAYBACK_TIME, style = MaterialTheme.typography.labelMedium)
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                        FilledIconButton(onClick = {
                            scope.launch { PracticeSession.configure(controller, null); controller?.let { if (playing) it.pause() else it.play() } }
                        }, enabled = controller != null, modifier = Modifier.size(56.dp)) {
                            Icon(if (playing) PauseIcon else Icons.Filled.PlayArrow, if (playing) "Pause" else "Play")
                        }
                    }
                    TextButton(enabled = valid, modifier = Modifier.align(Alignment.CenterHorizontally), onClick = {
                        scope.launch {
                            controller?.pause()
                            val ok = PracticeSession.configure(controller, PracticeRange(song.id.toString(), aMs!!, bMs!!,
                                repeat = false, kind = "preview"))
                            previewError = !ok
                            if (ok) { controller?.seekTo(aMs); controller?.play() }
                        }
                    }) { Text("Preview passage") }
                    val message = when {
                        controller?.playerError != null -> "Audio could not be loaded. Go back and retry playback."
                        !audioReady -> "Waiting for the audio length. Go back and retry playback if it does not load."
                        a.isBlank() || b.isBlank() -> "Set both boundaries to preview."
                        !valid -> "Use m:ss.mmm. End must be after start and within the song."
                        previewError -> "The passage could not start. Go back and retry playback."
                        else -> null
                    }
                    message?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    Spacer(Modifier.height(12.dp))
                }
            }
        }
    }
}
