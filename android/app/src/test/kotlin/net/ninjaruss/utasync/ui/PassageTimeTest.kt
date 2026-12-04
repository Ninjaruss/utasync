package net.ninjaruss.utasync.ui

import org.junit.Assert.*
import org.junit.Test

class PassageTimeTest {
    @Test fun editingRoundTripsMillisecondsIncludingLongSongs() {
        for (ms in listOf(0L, 1L, 59999L, 60000L, 3600123L)) assertEquals(ms, parsePassageTime(passageTimeText(ms)))
        assertEquals(8123L, parsePassageTime("0:08.123"))
        assertEquals(8100L, parsePassageTime("0:08.1"))
        assertEquals(8000L, parsePassageTime("0:08"))
    }
    @Test fun malformedAndOverflowingFieldsNeverBecomeZero() {
        for (s in listOf("", "-1:00", "0:60", "0:01.1234", "0:0x", "9999999999999999:00")) assertNull(parsePassageTime(s))
    }
}
