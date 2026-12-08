package net.ninjaruss.utasync.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import kotlin.math.abs

/** Recognize deliberate horizontal movement before scroll/click handlers claim it. */
internal fun Modifier.lyricSwipes(enabled: Boolean, onStep: (Int) -> Unit): Modifier = composed {
    val step by rememberUpdatedState(onStep)
    val density = LocalDensity.current.density
    pointerInput(enabled, density) {
        if (!enabled) return@pointerInput
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            if (down.type != PointerType.Touch || down.position.x < 24 * density ||
                down.position.x > size.width - 24 * density) return@awaitEachGesture
            var horizontal = false
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val change = event.changes.singleOrNull() ?: break
                if (change.id != down.id || change.isConsumed) break
                val moved = change.position - down.position
                val elapsed = change.uptimeMillis - down.uptimeMillis
                if (elapsed > 700) break
                if (!horizontal && abs(moved.y) > viewConfiguration.touchSlop && abs(moved.y) >= abs(moved.x)) break
                if (!horizontal && abs(moved.x) > viewConfiguration.touchSlop && abs(moved.x) >= abs(moved.y) * 1.5f)
                    horizontal = true
                if (horizontal) change.consume()
                if (!change.pressed) {
                    if (horizontal) lyricSwipeDelta(moved.x / density, moved.y / density, elapsed)?.let(step)
                    break
                }
                // An undecided gesture can belong to the vertical scroller or a long press.
                // Once either consumes it, later horizontal movement cannot turn it into a swipe.
                if (!horizontal && awaitPointerEvent(PointerEventPass.Final).changes.any { it.isConsumed }) break
            }
        }
    }
}
