package net.ninjaruss.utasync.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/**
 * The pause glyph, drawn here rather than imported.
 *
 * `Icons.Filled.PlayArrow` is in `material-icons-core`, which Compose already brings in, but
 * `Pause` is not: it lives in `material-icons-extended`, an artifact of several thousand vectors
 * added to the APK to get two rectangles. Adding a dependency is an "ask first" under CLAUDE.md
 * rule 5, and this is not a question worth asking.
 *
 * Two bars on the same 24×24 grid Material's own icons use, so it sits correctly beside
 * `PlayArrow` at any size. The fill is black because `Icon` tints whatever it is given — the
 * colour here is never the one drawn.
 */
val PauseIcon: ImageVector = ImageVector.Builder(
    name = "Pause",
    defaultWidth = 24.dp,
    defaultHeight = 24.dp,
    viewportWidth = 24f,
    viewportHeight = 24f,
).apply {
    path(fill = SolidColor(Color.Black)) {
        moveTo(6f, 5f); horizontalLineTo(10f); verticalLineTo(19f); horizontalLineTo(6f); close()
        moveTo(14f, 5f); horizontalLineTo(18f); verticalLineTo(19f); horizontalLineTo(14f); close()
    }
}.build()
