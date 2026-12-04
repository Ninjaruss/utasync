package net.ninjaruss.utasync.data

import androidx.room.Entity
import androidx.room.ForeignKey
import java.nio.ByteBuffer
import java.security.MessageDigest

/** Audio boundaries are a practice selection, never computed timings or user pins. */
@Entity(
    tableName = "practice_passages",
    foreignKeys = [ForeignKey(SongEntity::class, ["id"], ["songId"], onDelete = ForeignKey.CASCADE)],
    primaryKeys = ["songId"],
)
data class PracticePassage(
    val songId: Long,
    val firstLineIndex: Int,
    val lastLineIndex: Int,
    val startMs: Long,
    val endMs: Long,
    val lyricsFingerprint: String,
    val audioUriSnapshot: String,
)

fun validPassageRange(startMs: Long?, endMs: Long?, durationMs: Long): Boolean =
    startMs != null && endMs != null && durationMs > 0 && startMs >= 0 && startMs < endMs && endMs <= durationMs

/** Length-prefixed UTF-8 avoids ambiguity from lyric punctuation and embedded newlines. */
fun lyricsFingerprint(lines: List<LineEntity>): String {
    val hash = MessageDigest.getInstance("SHA-256")
    for (line in lines) {
        val bytes = line.text.toByteArray(Charsets.UTF_8)
        hash.update(ByteBuffer.allocate(8).putInt(line.lineIndex).putInt(bytes.size).array())
        hash.update(bytes)
    }
    return hash.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
}

fun PracticePassage.matches(song: SongEntity, lines: List<LineEntity>): Boolean =
    songId == song.id && audioUriSnapshot == song.audioUri && lyricsFingerprint == lyricsFingerprint(lines) &&
        firstLineIndex <= lastLineIndex && lines.any { it.lineIndex == firstLineIndex } &&
        lines.any { it.lineIndex == lastLineIndex }

/** Returns positions in the full sheet, not assumed zero-based stored line keys. */
fun PracticePassage.positions(lines: List<LineEntity>): List<Int> =
    lines.indices.filter { lines[it].lineIndex in firstLineIndex..lastLineIndex }

/** A partially timed SONG may have a fully timed passage. Never fill holes to make it follow. */
fun PracticePassage.canFollow(lines: List<LineEntity>, starts: List<Long?>, anchors: List<AnchorEntity>): Boolean {
    val positions = positions(lines)
    if (positions.isEmpty()) return false
    val times = positions.map { starts.getOrNull(it) ?: return false }
    if (times.any { it < startMs || it >= endMs } || times.zipWithNext().any { (a, b) -> a >= b }) return false
    val resolved = positions.associate { lines[it].lineIndex to starts[it] }
    return anchors.none { it.lineIndex in resolved && resolved[it.lineIndex] != it.timeMs }
}
