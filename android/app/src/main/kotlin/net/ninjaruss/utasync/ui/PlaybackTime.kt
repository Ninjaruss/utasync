package net.ninjaruss.utasync.ui

import net.ninjaruss.utasync.align.activeLineIndex

/**
 * What the player shows for a time it does not know yet.
 *
 * A song's length is unknown until the player has prepared the file, and `MediaController.duration`
 * is `TIME_UNSET` until then. Showing "0:00" for that would be a claim — a song that really is
 * zero long — so the unknown case gets its own glyph. Figure dashes, which are digit-width, so the
 * label does not jump when the real number arrives.
 */
const val UNKNOWN_PLAYBACK_TIME: String = "–:‒‒"

/**
 * A clock reading for the transport: `m:ss`, or `h:mm:ss` once an hour is on the clock.
 *
 * **Truncated, not rounded**, which is what every player does and is the only choice that stays
 * honest at the ends: rounding would show 0:01 the instant the song started, and a 3:46.6 song
 * would read 3:47 while its own last second never arrives. A negative value is not a time —
 * `TIME_UNSET` arrives as one — so it reads as unknown rather than as a number.
 */
fun formatPlaybackTime(ms: Long): String {
    if (ms < 0L) return UNKNOWN_PLAYBACK_TIME
    val totalSeconds = ms / 1000L
    val seconds = totalSeconds % 60L
    val minutes = (totalSeconds / 60L) % 60L
    val hours = totalSeconds / 3600L
    return if (hours > 0L) {
        "$hours:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}"
    } else {
        "$minutes:${seconds.toString().padStart(2, '0')}"
    }
}

/**
 * Where the seek bar's thumb sits, 0..1.
 *
 * An unknown or zero length gives 0, so the bar rests at the start rather than dividing by zero
 * or jumping to the end. Clamped, because a player can report a position slightly past the
 * duration at the very end of a file and a thumb must not travel outside its track.
 */
fun seekFraction(positionMs: Long, durationMs: Long): Float =
    if (durationMs <= 0L) 0f else (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)

/** The position a thumb at [fraction] of the way along a [durationMs] song means. */
fun seekTargetMs(fraction: Float, durationMs: Long): Long =
    if (durationMs <= 0L) 0L else (fraction.coerceIn(0f, 1f) * durationMs).toLong()

/**
 * Which line "Repeat line" should loop after the user drags the seek bar to [toMs], or null for
 * no loop.
 *
 * Repeat off stays off — dragging the bar is not a request to start looping.
 *
 * With repeat ON, the loop follows the playhead to the line it landed on. That is not a new rule:
 * tapping a lyric line while repeating already re-latches the loop to that line, and a scrub is
 * the same intent through a different control. The alternative — leaving the latch where it was —
 * means the loop drags the playhead back out of wherever the user just went, which reads as the
 * seek bar being broken.
 *
 * Landing before the first timed line clears the loop instead. There is no line there to repeat,
 * and the chip deselecting says so; carrying on looping a line the user has just scrubbed away
 * from would be the dishonest option.
 */
fun repeatLineAfterSeek(startsMs: List<Long?>, toMs: Long, currentRepeat: Int?): Int? {
    if (currentRepeat == null) return null
    return activeLineIndex(startsMs, toMs).takeIf { it >= 0 }
}
