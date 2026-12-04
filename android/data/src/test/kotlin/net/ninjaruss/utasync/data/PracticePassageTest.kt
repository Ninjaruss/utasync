package net.ninjaruss.utasync.data

import org.junit.Assert.*
import org.junit.Test

class PracticePassageTest {
    private val song = SongEntity(id = 1, title = "demo", audioUri = "file:demo", createdAtMs = 0)
    private fun lines() = (0..4).map { LineEntity(1, it, "original $it", if (it in 1..2) it * 1000L else null, null) }
    private fun passage(lines: List<LineEntity>) = PracticePassage(1, 1, 2, 1000, 3000, lyricsFingerprint(lines), song.audioUri)

    @Test fun boundariesAreNotLineTimings() {
        val lines = lines()
        val p = passage(lines)
        assertTrue(p.matches(song, lines))
        assertEquals(listOf(1, 2), p.positions(lines))
        assertTrue(p.canFollow(lines, resolveStarts(lines, emptyList()), emptyList()))
        assertEquals(Readiness.WORDS_ONLY, readinessOf(PrepareState.DONE, lines.size, 2))
        assertFalse(p.canFollow(lines.map { it.copy(startMs = null) }, List(5) { null }, emptyList()))
    }

    @Test fun replacementInvalidatesWordsButNotTimingUpdates() {
        val lines = lines()
        val p = passage(lines)
        assertTrue(p.matches(song, lines.map { it.copy(startMs = 9000) }))
        assertFalse(p.matches(song, lines.map { it.copy(text = it.text + " changed") }))
        assertFalse(p.matches(song.copy(audioUri = "file:other"), lines))
        assertFalse(p.matches(song, lines.reversed()))
    }

    @Test fun followRejectsMissingDuplicateOutOfRangeAndRepairedStarts() {
        val lines = lines()
        val p = passage(lines)
        assertFalse(p.canFollow(lines, listOf(null, 1000, null, null, null), emptyList()))
        assertFalse(p.canFollow(lines, listOf(null, 1000, 1000, null, null), emptyList()))
        assertFalse(p.canFollow(lines, listOf(null, 1000, 3000, null, null), emptyList()))
        assertFalse(p.canFollow(lines, listOf(null, 1000, 2000, null, null), listOf(AnchorEntity(1, 2, 800, "user"))))
    }

    @Test fun rangeValidationUsesActualKnownDuration() {
        assertFalse(validPassageRange(null, 2, 3))
        assertFalse(validPassageRange(0, null, 3))
        assertFalse(validPassageRange(0, 2, 0))
        assertFalse(validPassageRange(-1, 2, 3))
        assertFalse(validPassageRange(2, 2, 3))
        assertFalse(validPassageRange(2, 4, 3))
        assertTrue(validPassageRange(0, 3, 3))
    }
}
