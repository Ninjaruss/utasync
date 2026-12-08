package net.ninjaruss.utasync.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import net.ninjaruss.utasync.data.LineEntity

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun FocusLyrics(
    lines: List<LineEntity>, positions: List<Int>, cursor: Int, active: Int,
    focus: Boolean, timed: Boolean, fixing: Boolean, pinned: Set<Int>, starts: List<Long?>,
    wordsCache: LineWordsCache, onLine: (Int) -> Unit, onNudge: (Int) -> Unit,
    onTime: () -> Unit, onWord: (Int, Int) -> Unit, onStep: (Int) -> Boolean,
    swipesEnabled: Boolean = true,
) {
    @Composable fun lyric(index: Int, modifier: Modifier = Modifier) {
        val line = lines[index]
        val selected = index == cursor
        val current = index == active
        val accent = MaterialTheme.colorScheme.primary
        val shape = RoundedCornerShape(12.dp)
        val cue = when {
            current -> Modifier.background(MaterialTheme.colorScheme.primaryContainer, shape).border(1.dp, accent, shape)
                .drawBehind { drawRoundRect(accent, Offset(0f, 8.dp.toPx()),
                    Size(4.dp.toPx(), (size.height - 16.dp.toPx()).coerceAtLeast(0f)), CornerRadius(2.dp.toPx())) }
            selected && !timed -> Modifier.border(1.dp, MaterialTheme.colorScheme.outlineVariant, shape)
            else -> Modifier
        }
        val words = rememberLineWords(wordsCache, line.lineIndex, line.text)
        val longLabel = if (starts.getOrNull(index) != null) "Nudge this line's start" else "Time these lines"
        val longPress = { if (starts.getOrNull(index) != null) onNudge(index) else onTime() }
        val baseStyle = when {
            focus && !fixing && selected -> MaterialTheme.typography.displaySmall
            focus && !fixing -> MaterialTheme.typography.titleLarge.copy(fontSize = 20.sp, lineHeight = 28.sp)
            !timed && !focus && !fixing -> MaterialTheme.typography.titleLarge
            selected -> MaterialTheme.typography.headlineSmall
            else -> MaterialTheme.typography.titleMedium
        }
        val style = baseStyle.copy(
            fontWeight = if (selected && (focus || timed && active >= 0)) FontWeight.Medium else FontWeight.Normal,
            color = when {
                index == active -> MaterialTheme.colorScheme.primary
                selected -> MaterialTheme.colorScheme.onSurface
                else -> MaterialTheme.colorScheme.onSurfaceVariant
            },
        )
        Row(
            modifier.fillMaxWidth().padding(horizontal = 12.dp).heightIn(min = 48.dp).then(cue)
                .semantics {
                    this.selected = selected
                    if (current) stateDescription = "Current lyric"
                    else if (selected && !timed) stateDescription = "Selected for reading; audio position unchanged"
                    if (line.lineIndex in pinned) contentDescription = "Pinned: ${line.text}"
                }
                .combinedClickable(
                    onClickLabel = when {
                        fixing -> "Set this line's start to now"
                        !timed && focus && index < cursor -> "Previous line"
                        !timed && focus && index > cursor -> "Next line"
                        !timed -> "Select this line"
                        else -> "Seek to this line"
                    },
                    onClick = { onLine(index) }, onLongClickLabel = longLabel, onLongClick = longPress,
                ).padding(horizontal = 24.dp, vertical = if (focus && !fixing) 8.dp else 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (line.lineIndex in pinned) Text("📌 ", style = MaterialTheme.typography.labelSmall)
            Column(Modifier.weight(1f)) {
                if (selected && !timed && !fixing) Text("Selected for reading", style = MaterialTheme.typography.labelSmall)
                if (words == null) Text(line.text, style = style)
                else RubyText(words, onWordTap = { onWord(index, it) }, onWordLongPress = longPress,
                    onLongPressLabel = longLabel, tappable = (selected || !timed && !focus) && !fixing, baseStyle = style)
            }
            if (focus && !timed && !selected) Text(if (index < cursor) "⌃" else "⌄",
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 12.dp))
        }
    }

    val navigation = Modifier.lyricSwipes(swipesEnabled && !fixing) { onStep(it) }.semantics {
        if (!fixing) {
            contentDescription = "Lyrics"
            customActions = listOf(
                CustomAccessibilityAction("Previous lyric") { onStep(-1) },
                CustomAccessibilityAction("Next lyric") { onStep(1) },
            )
        }
    }

    if (focus && !fixing) {
        val center = positions.indexOf(cursor).coerceAtLeast(0)
        // Keep nearby phrases together rather than distributing them across the screen.
        // Natural heights retain ruby/wrapping; only overflowing content needs to scroll.
        Column(Modifier.fillMaxSize().then(navigation).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically)) {
            for (offset in -1..1) {
                positions.getOrNull(center + offset)?.let { lyric(it) }
            }
        }
    } else {
        val state = rememberLazyListState()
        LaunchedEffect(cursor, timed, positions) {
            if (timed && !fixing) positions.indexOf(cursor).takeIf { it >= 0 }
                ?.let { state.animateScrollToItem(maxOf(0, it - 2)) }
        }
        LazyColumn(state = state, modifier = Modifier.fillMaxSize().then(navigation)) {
            items(positions, key = { lines[it].lineIndex }) { lyric(it) }
        }
    }
}
