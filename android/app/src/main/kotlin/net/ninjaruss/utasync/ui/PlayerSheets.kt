package net.ninjaruss.utasync.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import net.ninjaruss.utasync.japanese.ReadingMode
import net.ninjaruss.utasync.playback.PracticeRange

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun LyricsControlsSheet(
    focus: Boolean, reading: ReadingMode, canPractice: Boolean, canInspect: Boolean,
    onFocus: (Boolean) -> Unit, onReading: (ReadingMode) -> Unit,
    onWords: () -> Unit, onSource: () -> Unit,
    onTap: () -> Unit, onFix: () -> Unit, onExport: () -> Unit, onSettings: () -> Unit, onClose: () -> Unit,
) {
    var readingsOpen by remember { mutableStateOf(false) }
    var toolsOpen by remember { mutableStateOf(false) }
    var helpOpen by remember { mutableStateOf(false) }
    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Lyrics", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
                TextButton(onClick = onClose) { Text("Done") }
            }
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
                Text("View", style = MaterialTheme.typography.labelMedium)
                Row {
                    listOf(true to "Focus", false to "All lyrics").forEach { (value, label) ->
                        TextButton(onClick = { onFocus(value) }, modifier = Modifier.semantics { selected = focus == value }) {
                            Text(label, fontWeight = if (focus == value) FontWeight.Bold else FontWeight.Normal)
                        }
                    }
                }
                TextButton(onClick = { readingsOpen = !readingsOpen }) { Text("Furigana · ${readingModeLabel(reading)}") }
                if (readingsOpen) ReadingMode.entries.forEach { mode ->
                    TextButton(onClick = { onReading(mode) }, modifier = Modifier.semantics { selected = reading == mode }) {
                        Text(readingModeLabel(mode), fontWeight = if (reading == mode) FontWeight.Bold else FontWeight.Normal)
                    }
                }
                if (reading == ReadingMode.SUNG) Text(SUNG_READING_CAVEAT, style = MaterialTheme.typography.bodySmall)
                HorizontalDivider(Modifier.padding(vertical = 12.dp))
                TextButton(onClick = onWords, enabled = canInspect) { Text(LINE_WORDS_HEADING) }
                TextButton(onClick = { helpOpen = !helpOpen }) { Text("Lyric navigation help") }
                if (helpOpen) Text("Swipe left for the next line or right for the previous. You can also tap a nearby line. " +
                    "Timed lyrics seek the audio; manual lyrics only change the selected words. " +
                    "Long-press a line to adjust its timing.", style = MaterialTheme.typography.bodySmall)
                HorizontalDivider(Modifier.padding(vertical = 12.dp))
                TextButton(onClick = { toolsOpen = !toolsOpen }) { Text(if (toolsOpen) "Lyrics and timing ▴" else "Lyrics and timing ▾") }
                if (toolsOpen) {
                    TextButton(onClick = onSource) { Text("Find or replace lyrics") }
                    TextButton(onClick = onTap, enabled = canPractice) { Text("Tap along") }
                    TextButton(onClick = onFix, enabled = canPractice) { Text("Fix timing") }
                    TextButton(onClick = onExport, enabled = canPractice) { Text("Export .lrc") }
                }
                TextButton(onClick = onSettings) { Text("Settings") }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun RepeatControlsSheet(
    range: PracticeRange?, manual: Boolean, canRepeatLine: Boolean, hasSaved: Boolean, canRepeatSong: Boolean,
    onRange: (PracticeRange) -> Unit, onRepeatLine: () -> Unit, onRepeatSong: () -> Unit, onChoose: () -> Unit,
    onResume: () -> Unit, onFirstLine: () -> Unit, onTime: () -> Unit,
    onStop: () -> Unit, onForget: () -> Unit, onClose: () -> Unit, canResumeSaved: Boolean = true,
) {
    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Practice", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
                TextButton(onClick = onClose) { Text("Done") }
            }
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
                if (range != null) {
                    Text(when (range.kind) {
                        "passage" -> "Passage · lines ${range.firstLine + 1}–${range.lastLine + 1}"
                        "line" -> "Line ${range.firstLine + 1}"
                        else -> "Whole song"
                    }, style = MaterialTheme.typography.titleMedium)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(if (range.repeat) "Repeat on" else "Repeat off")
                        Switch(modifier = Modifier.semantics { contentDescription = "Repeat practice" }, checked = range.repeat, onCheckedChange = { onRange(range.copy(repeat = it)) })
                    }
                    Text("Pause between repeats", style = MaterialTheme.typography.labelMedium)
                    FlowRow {
                        listOf(0L to "None", 2000L to "2 seconds", 5000L to "5 seconds").forEach { (ms, label) ->
                            TextButton(onClick = { onRange(range.copy(gapMs = ms)) },
                                modifier = Modifier.semantics { selected = range.gapMs == ms }) {
                                Text(label, fontWeight = if (range.gapMs == ms) FontWeight.Bold else FontWeight.Normal)
                            }
                        }
                    }
                    if (manual && range.kind == "passage") {
                        TextButton(onClick = onFirstLine) { Text("First line") }
                        TextButton(onClick = onTime) { Text("Time these lines") }
                    }
                    TextButton(onClick = onStop) { Text(if (range.kind == "passage") "Show whole song" else "Stop repeating") }
                } else {
                    if (hasSaved) TextButton(onClick = onResume) { Text(if (canResumeSaved) "Resume passage" else "Update saved passage") }
                }
                if (range?.kind != "line") TextButton(onClick = onRepeatLine, enabled = canRepeatLine) { Text("Repeat this line") }
                if (range?.kind != "song") TextButton(onClick = onRepeatSong, enabled = canRepeatSong) { Text("Repeat whole song") }
                TextButton(onClick = onChoose) { Text(if (range?.kind == "passage") "Change passage" else "Choose passage") }
                if (!hasSaved && range?.kind != "passage") Text("Choose a passage to save its words and audio for practice.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 8.dp))
                if (hasSaved) TextButton(onClick = onForget) { Text("Forget saved passage") }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}
