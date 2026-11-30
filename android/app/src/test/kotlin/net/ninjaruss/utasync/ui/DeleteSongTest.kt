package net.ninjaruss.utasync.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The rules behind removing a song. The library was add-only before this: a wrongly picked file
 * could be renamed but never got out, and picking a file is the first thing the app asks anyone
 * to do.
 */
class DeleteSongTest {
    @Test fun `the message always says the audio file is kept`() {
        // The app never copied the file; someone about to delete a song has every reason to fear
        // it is about to lose the download too.
        listOf(0, 1, 5).forEach { pins ->
            assertTrue(pins.toString(), deleteSongMessage(pins).contains("audio file on your device is not deleted"))
        }
    }

    @Test fun `hand-timed lines are counted in the warning, because nothing brings them back`() {
        assertTrue(deleteSongMessage(12).contains("12 lines you timed by hand"))
        // Singular, so the one case most likely to be a near-miss does not read as a bug.
        assertTrue(deleteSongMessage(1).contains("the 1 line you timed by hand"))
    }

    @Test fun `a song with no pins is not warned about losing work it never had`() {
        assertEquals(
            "Its lyrics and timings go with it. The audio file on your device is not deleted.",
            deleteSongMessage(0),
        )
    }

    @Test fun `the deleted song's file permission is released`() {
        assertEquals("content://a", audioUriToRelease("content://a", listOf("content://b")))
        assertEquals("content://a", audioUriToRelease("content://a", emptyList()))
    }

    @Test fun `a file another song still uses keeps its permission`() {
        // Nothing stops the same file being imported twice, and the two songs are separate rows.
        // Releasing on the first deletion would silently break the copy still in the library.
        assertNull(audioUriToRelease("content://a", listOf("content://b", "content://a")))
    }

    @Test fun `a blank uri is nothing to release`() {
        assertNull(audioUriToRelease("", emptyList()))
    }
}
