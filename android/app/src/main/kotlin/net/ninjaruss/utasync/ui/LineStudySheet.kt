package net.ninjaruss.utasync.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import net.ninjaruss.utasync.japanese.WordInfo

/** Holds the original line while studying; meanings never imply a sentence translation. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun LineStudySheet(
    words: List<WordInfo>, selected: Int?, onWord: (Int?) -> Unit,
    replayLabel: String?, onReplay: () -> Unit, onClose: () -> Unit, onResume: (() -> Unit)? = null,
) {
    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(LINE_WORDS_HEADING, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                TextButton(onClick = onClose) { Text("Done") }
            }
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)) {
                RubyText(words, onWordTap = { onWord(it) }, onWordLongPress = { onWord(null) },
                    onLongPressLabel = "Show all words", baseStyle = MaterialTheme.typography.headlineSmall,
                    selectedWordIndex = selected)
                Row {
                    if (replayLabel != null) TextButton(onClick = onReplay) { Text(replayLabel) }
                    if (selected != null) TextButton(onClick = { onWord(null) }) { Text("All words") }
                }
                HorizontalDivider()
                val word = selected?.let { words.getOrNull(it) }
                if (word != null) {
                    val card = wordCard(word)
                    Text(card.headword, style = MaterialTheme.typography.headlineSmall)
                    card.reading?.let { Text(it) }
                    card.alternates?.let { Text(it, color = MaterialTheme.colorScheme.tertiary) }
                    card.role?.let { Text(it) }
                    card.senses.forEach { Text(it) }
                    card.note?.let { Text(it) }
                } else {
                    Text(LINE_WORDS_NOTE, style = MaterialTheme.typography.bodySmall)
                    words.forEachIndexed { i, item ->
                        TextButton(onClick = { onWord(i) }, modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.fillMaxWidth()) {
                                val card = wordCard(item)
                                Text(card.reading?.let { "${card.headword}（$it）" } ?: card.headword,
                                    style = MaterialTheme.typography.titleMedium)
                                shortMeaning(item)?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
            }
            if (onResume != null) {
                HorizontalDivider()
                Text("Song paused for word study.", style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(top = 8.dp))
                Button(onClick = onResume, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) { Text("Resume song") }
            }
        }
    }
}
