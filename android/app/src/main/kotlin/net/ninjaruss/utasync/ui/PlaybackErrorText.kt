package net.ninjaruss.utasync.ui

import androidx.media3.common.PlaybackException

/**
 * What to tell someone when the player fails, kept out of the composable so the wording can be
 * read and tested.
 *
 * Nothing in the app listened for [PlaybackException] before this: the only `Player.Listener`
 * anywhere tracked position. Audio is never copied into the app — a song is a persisted content
 * URI pointing at the user's own file (ADR-0005) — so the file moving, being deleted, or sitting
 * on storage that is not mounted is an ordinary thing that happens to a working library. Pressing
 * Play then did nothing at all, with no message and nothing to act on, which reads as the app
 * being broken rather than the file being gone.
 *
 * The wording stays inside what the error code actually establishes. Android v1 plays local files
 * only, so nothing here may blame a network, and a decoder failure must not be reported as a
 * missing file: a user who deletes and re-imports a song because the app told them to, and hits
 * the same wall, has been sent on an errand by a guess.
 */
fun playbackErrorMessage(errorCode: Int): String = when (errorCode) {
    // The file is not where the stored URI says. By far the likeliest failure: tidying a Downloads
    // folder, a renamed file, an SD card taken out, or a cloud provider that dropped the grant.
    PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND,
    PlaybackException.ERROR_CODE_IO_NO_PERMISSION,
    ->
        "This song's audio file can't be opened. It may have been moved, renamed or deleted, " +
            "or be on storage that isn't available right now. Add the file again to fix the song."

    // The file was reached and read, and its contents are the problem. Saying "moved or deleted"
    // here would send the user to look for a file that is sitting exactly where they left it.
    PlaybackException.ERROR_CODE_DECODING_FAILED,
    PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
    PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED,
    PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
    PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
    ->
        "This device can't play this audio file — the format isn't supported, or the file is " +
            "damaged. Converting it to .mp3 or .m4a usually works."

    // Nothing is wrong with the song or the file; the device would not give us the audio output.
    PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED,
    PlaybackException.ERROR_CODE_AUDIO_TRACK_WRITE_FAILED,
    ->
        "The device wouldn't start audio playback. Another app may be holding the audio output — " +
            "try again in a moment."

    // Everything else, including codes a later Media3 adds. The code is named on purpose: it is
    // the one thing that makes a report of this actionable, and inventing a cause would not be.
    else -> "Playback failed (error $errorCode). The song is still in your library."
}
