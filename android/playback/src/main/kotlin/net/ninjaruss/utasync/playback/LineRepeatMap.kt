package net.ninjaruss.utasync.playback

/** Resolved line starts only: no lyric text or dictionary data crosses the media session. */
data class LineRepeatMap(val mediaId: String, val startsMs: List<Long>, val lineKeys: List<Int>, val gapMs: Long = 0) {
    fun valid(durationMs: Long): Boolean = startsMs.size == lineKeys.size && lineKeys.distinct().size == lineKeys.size &&
        lineKeys.all { it >= 0 } && startsMs.all { it >= 0 && it < durationMs } &&
        startsMs.zipWithNext().all { (a, b) -> a <= b } && gapMs in listOf(0L, 2000L, 5000L)

    fun at(positionMs: Long, durationMs: Long): PracticeRange? {
        if (!valid(durationMs)) return null
        val i = startsMs.indexOfLast { it <= positionMs }
        if (i < 0) return null
        val end = startsMs.drop(i + 1).firstOrNull { it > startsMs[i] } ?: durationMs
        return PracticeRange(mediaId, startsMs[i], end, gapMs = gapMs, kind = "line", firstLine = lineKeys[i])
    }
}
