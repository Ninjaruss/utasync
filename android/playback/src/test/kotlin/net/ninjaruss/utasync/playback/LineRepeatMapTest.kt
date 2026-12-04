package net.ninjaruss.utasync.playback

import org.junit.Assert.*
import org.junit.Test

class LineRepeatMapTest {
    @Test fun mapsDuplicateStartsToTheLastLineAndStopsAtNextDistinctStart() {
        val map = LineRepeatMap("song", listOf(100, 100, 700), listOf(2, 4, 8))
        assertNull(map.at(99, 1000))
        assertEquals(4, map.at(100, 1000)?.firstLine)
        assertEquals(700L, map.at(100, 1000)?.endMs)
        assertEquals(1000L, map.at(999, 1000)?.endMs)
    }

    @Test fun rejectsMismatchedKeysReversedTimesAndStartsOutsideAudio() {
        assertFalse(LineRepeatMap("s", listOf(0), emptyList()).valid(1000))
        assertFalse(LineRepeatMap("s", listOf(500, 100), listOf(0, 1)).valid(1000))
        assertFalse(LineRepeatMap("s", listOf(1000), listOf(0)).valid(1000))
        assertFalse(LineRepeatMap("s", listOf(0, 500), listOf(1, 1)).valid(1000))
        assertNull(LineRepeatMap("s", emptyList(), emptyList()).at(500, 1000))
    }
}
