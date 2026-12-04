package net.ninjaruss.utasync.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** Thin visual track; the Material slider retains its full touch target and accessibility. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PracticeSeekBar(
    value: Float, onValueChange: (Float) -> Unit, enabled: Boolean,
    onValueChangeFinished: (() -> Unit)? = null,
) {
    Slider(value, onValueChange, enabled = enabled, onValueChangeFinished = onValueChangeFinished,
        modifier = Modifier.semantics { contentDescription = "Song position" },
        thumb = { Box(Modifier.size(12.dp).background(MaterialTheme.colorScheme.primary, CircleShape)) },
        track = { SliderDefaults.Track(it, modifier = Modifier.height(3.dp), enabled = enabled) })
}
