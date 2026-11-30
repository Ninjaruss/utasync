package net.ninjaruss.utasync.ui

import androidx.media3.common.PlaybackException
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Playback failure was silent: no `onPlayerError` listener existed anywhere, so a song whose file
 * had moved simply did not start. These tests hold the wording to what each error code actually
 * establishes, because the wrong cause sends the user to fix something that is not broken.
 */
class PlaybackErrorTextTest {
    @Test fun `a missing file says the file, and says how to fix the song`() {
        val message = playbackErrorMessage(PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND)
        assertTrue(message, message.contains("can't be opened"))
        assertTrue(message, message.contains("Add the file again"))
    }

    @Test fun `a lost permission reads as the file being unavailable, not as a bug`() {
        // Same user-facing situation: the URI we stored no longer gets us the bytes.
        assertTrue(playbackErrorMessage(PlaybackException.ERROR_CODE_IO_NO_PERMISSION).contains("can't be opened"))
    }

    @Test fun `a decoder failure never blames a missing file`() {
        // The file was found and read. Telling someone to re-add a file that is exactly where they
        // left it is an errand, and they would hit the same wall at the end of it.
        listOf(
            PlaybackException.ERROR_CODE_DECODING_FAILED,
            PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
        ).forEach { code ->
            val message = playbackErrorMessage(code)
            assertTrue("$code: $message", message.contains("format isn't supported"))
            assertFalse("$code: $message", message.contains("moved"))
        }
    }

    @Test fun `no message blames a network, because v1 plays local files only`() {
        // ADR-0005: Android v1 is local audio. A "check your connection" message would be a lie
        // on every path, and these two codes are the ones that invite it.
        listOf(
            PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
            PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS,
            PlaybackException.ERROR_CODE_IO_UNSPECIFIED,
            PlaybackException.ERROR_CODE_UNSPECIFIED,
        ).forEach { code ->
            val message = playbackErrorMessage(code)
            listOf("network", "internet", "connection", "offline").forEach { word ->
                assertFalse("$code: $message", message.lowercase().contains(word))
            }
        }
    }

    @Test fun `an unrecognised code still names itself, so a report can carry it`() {
        val message = playbackErrorMessage(987654)
        assertTrue(message, message.contains("987654"))
        // And it does not imply the song is lost: the row is still there, the file may be fine.
        assertTrue(message, message.contains("still in your library"))
    }
}
