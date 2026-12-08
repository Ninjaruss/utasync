package net.ninjaruss.utasync.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LyricNavigationTest {
    @Test fun manualNavigationUsesTheVisiblePassageAndDoesNotWrap() {
        val positions = listOf(2, 4, 5)
        val starts = List<Long?>(6) { null }
        assertEquals(4, adjacentLyricPosition(positions, 2, starts, 9000, 1))
        assertEquals(2, adjacentLyricPosition(positions, 4, starts, 100, -1))
        assertNull(adjacentLyricPosition(positions, 2, starts, 9000, -1))
        assertNull(adjacentLyricPosition(positions, 5, starts, 100, 1))
    }

    @Test fun timedNavigationFindsTheFirstLineBeforePlaybackAndTheLastAfterPlayback() {
        val starts = listOf(2000L, 6000L, 9000L)
        assertEquals(0, adjacentLyricPosition(listOf(0, 1, 2), null, starts, 0, 1))
        assertNull(adjacentLyricPosition(listOf(0, 1, 2), null, starts, 0, -1))
        assertEquals(2, adjacentLyricPosition(listOf(0, 1, 2), null, starts, 10000, -1))
        assertNull(adjacentLyricPosition(listOf(0, 1, 2), null, starts, 10000, 1))
    }

    @Test fun aGapUsesPlaybackPositionAndAnEmptySheetHasNoTarget() {
        val starts = listOf<Long?>(2000, null, 9000)
        assertEquals(2, adjacentLyricPosition(listOf(0, 2), null, starts, 5000, 1))
        assertEquals(0, adjacentLyricPosition(listOf(0, 2), null, starts, 5000, -1))
        assertNull(adjacentLyricPosition(emptyList(), null, starts, 5000, 1))
    }

    @Test fun activeTimedNavigationMovesInLyricOrder() {
        assertEquals(2, adjacentLyricPosition(listOf(0, 2, 3), 0, listOf(1000L, null, 3000L, 5000L), 1200, 1))
        assertEquals(0, adjacentLyricPosition(listOf(0, 2, 3), 2, listOf(1000L, null, 3000L, 5000L), 3500, -1))
    }

    @Test fun deliberateSwipesWorkInBothDirections() {
        assertEquals(1, lyricSwipeDelta(-120f, 0f, 240))
        assertEquals(-1, lyricSwipeDelta(120f, 10f, 240))
    }

    @Test fun shortVerticalDiagonalAndLongGesturesAreNotNavigation() {
        assertNull(lyricSwipeDelta(-20f, 0f, 240))
        assertNull(lyricSwipeDelta(-10f, 140f, 240))
        assertNull(lyricSwipeDelta(-100f, 80f, 240))
        assertNull(lyricSwipeDelta(-120f, 0f, 1000))
    }
}
