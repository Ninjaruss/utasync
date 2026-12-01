package net.ninjaruss.utasync.ui

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Settings screen's own copy. The screen exists because all of this used to sit at the bottom
 * of a per-song Lyrics screen, which meant none of it could be reached on a first run: with an
 * empty library there is no song to open.
 */
class SettingsCopyTest {
    @Test fun `the automatic-lookup caption says what the switch does not turn off`() {
        // "Automatic" reads as "the only way". Someone who turns it off must not be left
        // believing they have lost search, paste and .lrc import as well.
        for (kept in listOf("Searching", "pasting", ".lrc")) {
            assertTrue("the caption no longer mentions '$kept'", AUTO_LOOKUP_CAPTION.contains(kept))
        }
    }

    @Test fun `the caption does not point at this screen for the search`() {
        // It moved off the Lyrics screen, so "searching below" is no longer true: the search is
        // on a different screen now and the words have to say which.
        assertFalse(AUTO_LOOKUP_CAPTION.contains("below"))
        assertTrue(AUTO_LOOKUP_CAPTION.contains("Lyrics"))
    }

    @Test fun `the licence credit is still carried by a screen, not only by a file`() {
        // CC BY-SA requires the credit IN THE APP (spec section 5). It moved screens; what must
        // never happen is it moving nowhere. android/RELEASING.md records where it lives.
        assertTrue(DICTIONARY_ATTRIBUTION.isNotEmpty())
        assertTrue(DICTIONARY_ATTRIBUTION.all { it.isNotBlank() })
    }
}
