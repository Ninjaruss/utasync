package net.ninjaruss.utasync.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Unlike a fixed-height app bar, the title + untimed label can grow at accessibility sizes. */
@Composable
internal fun PlayerHeader(title: @Composable () -> Unit, onBack: () -> Unit,
    onLyrics: () -> Unit, fixing: Boolean, onDone: () -> Unit) {
    Row(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars)
        .heightIn(min = 64.dp).padding(horizontal = 4.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") }
        Box(Modifier.weight(1f).padding(horizontal = 4.dp)) {
            ProvideTextStyle(MaterialTheme.typography.titleLarge) { title() }
        }
        if (fixing) TextButton(onClick = onDone) { Text("Done") }
        TextButton(onClick = onLyrics) { Text("Lyrics") }
    }
}
