package net.ninjaruss.utasync.playback

import android.os.Bundle
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/** Service state survives UI recreation, never process death. Positions remain song-relative. */
data class PracticeRange(
    val mediaId: String,
    val startMs: Long,
    val endMs: Long,
    val repeat: Boolean = true,
    val gapMs: Long = 0,
    val kind: String = "passage",
    val firstLine: Int = -1,
    val lastLine: Int = -1,
) {
    fun toBundle() = Bundle().apply {
        putString("mediaId", mediaId); putLong("start", startMs); putLong("end", endMs)
        putBoolean("repeat", repeat); putLong("gap", gapMs); putString("kind", kind)
        putInt("first", firstLine); putInt("last", lastLine)
    }

    companion object {
        fun fromBundle(b: Bundle): PracticeRange? {
            val id = b.getString("mediaId") ?: return null
            val start = b.getLong("start", -1); val end = b.getLong("end", -1)
            val gap = b.getLong("gap")
            if (start < 0 || end <= start || gap !in listOf(0L, 2000L, 5000L)) return null
            return PracticeRange(id, start, end, b.getBoolean("repeat"), gap,
                b.getString("kind") ?: "passage", b.getInt("first", -1), b.getInt("last", -1))
        }
    }
}

object PracticeSession {
    const val SET = "net.ninjaruss.utasync.SET_PRACTICE"
    const val CLEAR = "net.ninjaruss.utasync.CLEAR_PRACTICE"
    const val RANGE = "practice_range"
    const val WAITING = "practice_waiting"
    const val GENERATION = "practice_generation"
    const val LINES = "net.ninjaruss.utasync.PRACTICE_LINES"
    const val TOGGLE = "net.ninjaruss.utasync.TOGGLE_REPEAT"

    fun range(controller: MediaController?): PracticeRange? = controller?.sessionExtras
        ?.getBundle(RANGE)?.let(PracticeRange::fromBundle)

    fun set(controller: MediaController?, range: PracticeRange?) =
        controller?.sendCustomCommand(SessionCommand(if (range == null) CLEAR else SET, Bundle.EMPTY),
            range?.toBundle() ?: Bundle.EMPTY)

    fun setLines(controller: MediaController?, map: LineRepeatMap) {
        controller?.sendCustomCommand(SessionCommand(LINES, Bundle.EMPTY), Bundle().apply {
            putString("mediaId", map.mediaId); putLongArray("starts", map.startsMs.toLongArray())
            putIntArray("keys", map.lineKeys.toIntArray()); putLong("gap", map.gapMs)
        })
    }

    fun toggle(controller: MediaController?) = controller?.sendCustomCommand(SessionCommand(TOGGLE, Bundle.EMPTY), Bundle.EMPTY)

    suspend fun configure(controller: MediaController?, range: PracticeRange?): Boolean {
        val future = set(controller, range) ?: return false
        return suspendCancellableCoroutine { continuation ->
            future.addListener({
                val ok = runCatching { future.get().resultCode == SessionResult.RESULT_SUCCESS }.getOrDefault(false)
                if (continuation.isActive) continuation.resume(ok)
            }, { it.run() })
        }
    }
}
