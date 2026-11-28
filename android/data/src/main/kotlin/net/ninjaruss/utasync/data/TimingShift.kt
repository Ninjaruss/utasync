package net.ninjaruss.utasync.data

/**
 * Moving every computed line of a song by one amount — the whole-song correction the app
 * lacked. L71 measured the cost of lacking it: a draft wrong by a 7.94 s constant lag
 * needed 63 separate taps, 21 more than its structure actually deserved, because the only
 * repair available was line by line.
 *
 * It moves the **computed** times only. A user's pin is not shifted anywhere, because a
 * pin was placed against this audio and is therefore already right; it is [resolveStarts]
 * that reconciles the two afterwards. The user is the authority (ADR-0002).
 */

/**
 * The shift that can actually be applied, which is [deltaMs] unless that would take the
 * earliest line below zero.
 *
 * The limit is on the **delta**, never on each line. Clamping line by line would pile the
 * early lines onto zero and quietly change the song's spacing, which is the one thing a
 * whole-song shift must not do — the gaps are the part that is right.
 *
 * Zero when the song has no computed times at all: there is nothing to move.
 */
fun effectiveShift(lines: List<LineEntity>, deltaMs: Long): Long {
    val earliest = lines.mapNotNull { it.startMs }.minOrNull() ?: return 0
    return maxOf(deltaMs, -earliest)
}

/**
 * [lines] with every computed start and end moved by [effectiveShift]. A line with no time
 * stays untimed, and nothing else about any line changes.
 */
fun shiftLines(lines: List<LineEntity>, deltaMs: Long): List<LineEntity> {
    val by = effectiveShift(lines, deltaMs)
    if (by == 0L) return lines
    return lines.map {
        it.copy(
            startMs = it.startMs?.plus(by),
            endMs = it.endMs?.plus(by),
        )
    }
}
