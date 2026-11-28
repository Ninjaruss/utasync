package net.ninjaruss.utasync.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Moving every computed line by one amount. L71 measured why this exists: a song whose
 * draft was wrong by a 7.94 s constant lag needed 63 separate taps, because the app had no
 * way to say "all of this is late".
 */
class TimingShiftTest {
    private fun line(i: Int, start: Long?, end: Long? = null) =
        LineEntity(songId = 1, lineIndex = i, text = "x", startMs = start, endMs = end)

    @Test fun `every timed line moves by the same amount, start and end together`() {
        val out = shiftLines(listOf(line(0, 1_000, 2_000), line(1, 5_000, 6_000)), 500)
        assertEquals(listOf(1_500L, 5_500L), out.map { it.startMs })
        assertEquals(listOf(2_500L, 6_500L), out.map { it.endMs })
    }

    @Test fun `a line with no time stays untimed`() {
        val out = shiftLines(listOf(line(0, null), line(1, 4_000)), 250)
        assertNull(out[0].startMs)
        assertEquals(4_250L, out[1].startMs)
    }

    @Test fun `nothing else about a line is touched`() {
        val before = line(3, 1_000, 2_000).copy(text = "words")
        val after = shiftLines(listOf(before), 100).single()
        assertEquals(before.copy(startMs = 1_100, endMs = 2_100), after)
    }

    /**
     * The clamp is on the DELTA, not on each line. Clamping per line would squash the
     * early lines together and silently change the song's spacing, which is the one thing
     * a whole-song shift must never do.
     */
    @Test fun `a shift that would take a line below zero is limited, keeping every gap`() {
        val lines = listOf(line(0, 1_000), line(1, 4_000), line(2, 9_000))
        val out = shiftLines(lines, -5_000)
        assertEquals(listOf(0L, 3_000L, 8_000L), out.map { it.startMs })
        // Gaps before: 3000, 5000. Gaps after: the same.
        assertEquals(
            lines.zipWithNext().map { (a, b) -> b.startMs!! - a.startMs!! },
            out.zipWithNext().map { (a, b) -> b.startMs!! - a.startMs!! },
        )
    }

    @Test fun `the shift actually applied is reported, so the user is not told a number that was clamped`() {
        val lines = listOf(line(0, 1_000), line(1, 4_000))
        assertEquals(-1_000L, effectiveShift(lines, -5_000))
        assertEquals(750L, effectiveShift(lines, 750))
        assertEquals(0L, effectiveShift(emptyList(), 750))
    }

    @Test fun `a song with no timed lines cannot be shifted`() {
        val lines = listOf(line(0, null), line(1, null))
        assertEquals(lines, shiftLines(lines, 2_000))
        assertEquals(0L, effectiveShift(lines, 2_000))
    }

    @Test fun `shifting by nothing changes nothing`() {
        val lines = listOf(line(0, 1_000, 2_000), line(1, 5_000))
        assertEquals(lines, shiftLines(lines, 0))
    }

    @Test fun `a shift and its opposite return the song exactly`() {
        val lines = listOf(line(0, 1_000, 2_000), line(1, 5_000, 6_000))
        assertEquals(lines, shiftLines(shiftLines(lines, 1_234), -1_234))
    }
}
