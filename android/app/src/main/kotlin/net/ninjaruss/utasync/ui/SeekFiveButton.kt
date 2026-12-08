package net.ninjaruss.utasync.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val seekArrow = ImageVector.Builder("Seek five seconds", 28.dp, 28.dp, 24f, 24f).apply {
    path(stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f,
        strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round) {
        moveTo(4f, 9f)
        curveTo(5.3f, 5.5f, 8.5f, 3.5f, 12f, 4f)
        curveTo(16.5f, 4.5f, 20f, 8f, 20f, 12f)
        curveTo(20f, 16.5f, 16.5f, 20f, 12f, 20f)
        curveTo(8.5f, 20f, 5.2f, 18f, 4f, 15f)
        moveTo(4f, 4f); lineTo(4f, 9f); lineTo(9f, 9f)
    }
}.build()

@Composable
internal fun SeekFiveButton(forward: Boolean, enabled: Boolean, onClick: () -> Unit) {
    IconButton(onClick, enabled = enabled, modifier = Modifier.size(48.dp).semantics {
        contentDescription = if (forward) "Forward 5 seconds" else "Rewind 5 seconds"
    }) {
        Box(Modifier.size(28.dp), contentAlignment = Alignment.Center) {
            Icon(seekArrow, null, Modifier.size(28.dp).graphicsLayer { scaleX = if (forward) -1f else 1f })
            Text("5", fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(top = 2.dp).clearAndSetSemantics { })
        }
    }
}
