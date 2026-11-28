package net.ninjaruss.utasync.ui

import net.ninjaruss.utasync.data.AnchorEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Undo for the one-tap line fix. A mistimed tap must not cost more than the mistake it
 * fixes, so every fix remembers exactly what the line had before it — including a pin the
 * user had nudged, and including nothing at all.
 */
class LineFixSessionTest {
    private fun pin(line: Int, ms: Long, source: String = "user") =
        AnchorEntity(songId = 1, lineIndex = line, timeMs = ms, source = source)

    @Test fun `a fresh session has nothing to undo`() {
        val s = LineFixSession()
        assertFalse(s.canUndo)
        assertEquals(0, s.count)
        assertNull(s.undoLast())
    }

    @Test fun `undo returns the most recent fix and removes it`() {
        val s = LineFixSession()
        s.record(3, null)
        s.record(7, pin(7, 1_000))
        assertEquals(2, s.count)

        val last = s.undoLast()
        assertEquals(7, last!!.lineIndex)
        assertEquals(1_000L, last.previous!!.timeMs)
        assertEquals(1, s.count)

        val first = s.undoLast()
        assertEquals(3, first!!.lineIndex)
        // Nothing was there before, so undoing means removing the pin, not restoring one.
        assertNull(first.previous)
        assertFalse(s.canUndo)
    }

    @Test fun `fixing the same line twice undoes one step at a time`() {
        val s = LineFixSession()
        s.record(5, null)
        s.record(5, pin(5, 2_000))
        // The second undo must restore "no pin", not the value the first fix wrote.
        assertEquals(2_000L, s.undoLast()!!.previous!!.timeMs)
        assertNull(s.undoLast()!!.previous)
        assertNull(s.undoLast())
    }

    @Test fun `an automatic pin is remembered as automatic, so undo cannot promote it`() {
        // Restoring an "auto" pin as a user pin would silently turn a computed time into a
        // hand-placed one, which outranks every later automatic write (ADR-0002).
        val s = LineFixSession()
        s.record(2, pin(2, 500, source = "auto"))
        assertEquals("auto", s.undoLast()!!.previous!!.source)
    }

    @Test fun `the session can be emptied without touching the song`() {
        val s = LineFixSession()
        s.record(1, null)
        s.clear()
        assertFalse(s.canUndo)
        assertEquals(0, s.count)
    }

    @Test fun `count is what the user is told, so it follows undo`() {
        val s = LineFixSession()
        repeat(3) { s.record(it, null) }
        assertEquals(3, s.count)
        s.undoLast()
        assertEquals(2, s.count)
        assertTrue(s.canUndo)
    }

    // ---- What the mode says about itself. ----

    @Test fun `the hint states the gesture before anything has been done`() {
        val hint = fixTimingHint(0)
        assertTrue(hint, hint.contains("tap", ignoreCase = true))
        // A mode whose rule is not on screen is one the user has to guess at.
        assertTrue(hint, hint.contains("start"))
    }

    @Test fun `the hint counts what has changed, so leaving the mode is never a guess`() {
        assertTrue(fixTimingHint(1).startsWith("1 line "))
        assertTrue(fixTimingHint(4).startsWith("4 lines "))
        // Singular and plural are not the same sentence.
        assertFalse(fixTimingHint(1).contains("lines"))
    }

    @Test fun `every hint offers a way out once there is something to undo`() {
        for (n in 1..3) assertTrue(fixTimingHint(n), fixTimingHint(n).contains("Undo"))
    }

    // ---- Moving every line at once (ledger L71). ----

    @Test fun `a whole-song shift states its size and its direction`() {
        val later = shiftAllNotice(7_940)
        assertTrue(later, later.contains("7.9 s"))
        assertTrue(later, later.contains("later"))
        val earlier = shiftAllNotice(-1_500)
        assertTrue(earlier, earlier.contains("1.5 s"))
        assertTrue(earlier, earlier.contains("earlier"))
        // A shift that moved everything must never read as having moved nothing.
        assertNotEquals(shiftAllNotice(0), later)
    }

    @Test fun `a shift of nothing says so rather than claiming a move`() {
        val none = shiftAllNotice(0)
        assertFalse(none, none.contains("moved"))
    }

    @Test fun `every shift that happened offers the way back`() {
        for (ms in listOf(-9_000L, -100L, 100L, 9_000L)) {
            assertTrue(ms.toString(), shiftAllNotice(ms).contains("Undo shift"))
        }
    }
}
