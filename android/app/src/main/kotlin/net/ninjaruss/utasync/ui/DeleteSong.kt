package net.ninjaruss.utasync.ui

/**
 * The rules behind removing a song from the library, kept out of the composable so they can be
 * read and tested.
 *
 * The library was add-only until now: there was no `@Delete`, no SQL and no control anywhere in
 * the app. The first step of using Utasync is picking a file off the device, so picking the wrong
 * one is going to be common, and a mistake that cannot be undone makes the library grow
 * monotonically with every wrong guess.
 */

/**
 * The confirmation body for deleting a song, given how many of its lines the user timed by hand.
 *
 * Deleting the song deletes those pins with it, and they are the one thing in the database the
 * user made themselves — minutes of tapping along, which no re-import brings back. So the count
 * is named, rather than hidden behind a generic "are you sure". The audio file is named too, in
 * the other direction: the app never copied it and does not delete it, and someone about to
 * remove a song has every reason to fear otherwise.
 */
fun deleteSongMessage(userPinCount: Int): String {
    val timings = when (userPinCount) {
        0 -> "Its lyrics and timings go with it."
        1 -> "Its lyrics and timings go with it, including the 1 line you timed by hand."
        else -> "Its lyrics and timings go with it, including the $userPinCount lines you timed by hand."
    }
    return "$timings The audio file on your device is not deleted."
}

/**
 * The audio URI whose read permission may now be given back, or null to keep holding it.
 *
 * Importing takes a *persistable* read permission on the chosen file so the song still plays after
 * a reboot, and Android caps how many of those an app may hold. Deleting songs without releasing
 * them would eventually cost a newly imported song its permission, with nothing on screen to
 * explain why that one song will not play.
 *
 * It is null when any remaining song still names the same file. The same file can be imported
 * twice — nothing stops it, and the two songs are separate rows — so releasing on the first
 * deletion would take the audio away from the copy that is still in the library.
 *
 * @param remainingUris every [net.ninjaruss.utasync.data.SongEntity.audioUri] still in the
 *   library, the deleted song's row already gone.
 */
fun audioUriToRelease(deletedUri: String, remainingUris: List<String>): String? =
    deletedUri.takeIf { it.isNotBlank() && it !in remainingUris }
