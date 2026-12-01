package net.ninjaruss.utasync.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The player had no transport at all until now: no position, no duration, no way to move through
 * a song except by tapping a lyric line. These are the pure parts of the one it has.
 */
class PlaybackTimeTest {
    @Test fun `a clock reading pads seconds but not minutes`() {
        assertEquals("0:00", formatPlaybackTime(0))
        assertEquals("0:07", formatPlaybackTime(7_000))
        assertEquals("1:04", formatPlaybackTime(64_000))
        assertEquals("12:34", formatPlaybackTime(754_000))
    }

    @Test fun `time is truncated, never rounded`() {
        // Rounding would show 0:01 the instant the song started, and a 3:46.6 song would read
        // 3:47 while its own last second never arrived.
        assertEquals("0:00", formatPlaybackTime(999))
        assertEquals("3:46", formatPlaybackTime(226_600))
    }

    @Test fun `an hour-long recording grows a third field rather than counting past 60`() {
        assertEquals("1:00:00", formatPlaybackTime(3_600_000))
        assertEquals("1:02:03", formatPlaybackTime(3_723_000))
    }

    @Test fun `a length the player does not know yet is not reported as zero`() {
        // TIME_UNSET arrives negative. "0:00" would be a claim: a song that really is zero long.
        assertEquals(UNKNOWN_PLAYBACK_TIME, formatPlaybackTime(-1))
        assertEquals(UNKNOWN_PLAYBACK_TIME, formatPlaybackTime(Long.MIN_VALUE + 1))
    }

    @Test fun `the thumb sits proportionally along a known song`() {
        assertEquals(0f, seekFraction(0, 200_000), 1e-6f)
        assertEquals(0.5f, seekFraction(100_000, 200_000), 1e-6f)
        assertEquals(1f, seekFraction(200_000, 200_000), 1e-6f)
    }

    @Test fun `an unknown length rests the thumb at the start instead of dividing by zero`() {
        assertEquals(0f, seekFraction(5_000, 0), 1e-6f)
        assertEquals(0f, seekFraction(5_000, -1), 1e-6f)
    }

    @Test fun `a position past the end cannot push the thumb off its track`() {
        // Players do report a position slightly past the duration at the very end of a file.
        assertEquals(1f, seekFraction(200_500, 200_000), 1e-6f)
    }

    @Test fun `a thumb position maps back to the millisecond it means`() {
        assertEquals(100_000L, seekTargetMs(0.5f, 200_000))
        assertEquals(0L, seekTargetMs(0.5f, 0))
        assertEquals(200_000L, seekTargetMs(1.5f, 200_000))
        assertEquals(0L, seekTargetMs(-0.5f, 200_000))
    }

    // ---- what a drag does to the repeat loop ----

    private val starts = listOf<Long?>(10_000, 20_000, null, 40_000)

    @Test fun `dragging the bar never starts a loop that was off`() {
        assertNull(repeatLineAfterSeek(starts, 25_000, null))
    }

    @Test fun `an active loop follows the playhead to the line it landed on`() {
        // The same rule tapping a lyric line already follows; a scrub is the same intent through
        // a different control. Leaving the latch behind would drag the playhead back out of
        // wherever the user just went.
        assertEquals(1, repeatLineAfterSeek(starts, 25_000, 0))
        assertEquals(3, repeatLineAfterSeek(starts, 50_000, 0))
    }

    @Test fun `an untimed line is never latched, the timed one before it is`() {
        // Index 2 has no start, so the loop stays on line 1, whose range covers that stretch.
        assertEquals(1, repeatLineAfterSeek(starts, 30_000, 0))
    }

    @Test fun `scrubbing before the first line clears the loop rather than keeping a stale one`() {
        assertNull(repeatLineAfterSeek(starts, 2_000, 0))
    }

    @Test fun `a song with no timed lines has nothing to latch`() {
        assertNull(repeatLineAfterSeek(listOf(null, null), 5_000, 0))
    }
}
