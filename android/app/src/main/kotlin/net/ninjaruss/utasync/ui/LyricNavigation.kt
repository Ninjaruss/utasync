package net.ninjaruss.utasync.ui

import kotlin.math.abs

/** Positions are restricted to the shown passage and exclude blank lyric rows. */
internal fun adjacentLyricPosition(
    positions: List<Int>, current: Int?, starts: List<Long?>, positionMs: Long, delta: Int,
): Int? {
    require(delta == -1 || delta == 1)
    val at = positions.indexOf(current)
    if (at >= 0) return positions.getOrNull(at + delta)
    return if (delta > 0) positions.firstOrNull { (starts.getOrNull(it) ?: Long.MIN_VALUE) > positionMs }
        else positions.lastOrNull { (starts.getOrNull(it) ?: Long.MAX_VALUE) < positionMs }
}

/** Initial interaction choices measured in ledger L79; not physical-phone calibration. */
internal fun lyricSwipeDelta(dxDp: Float, dyDp: Float, elapsedMs: Long): Int? {
    if (elapsedMs > 700 || abs(dxDp) < 56 || abs(dxDp) < abs(dyDp) * 1.5f) return null
    return if (dxDp < 0) 1 else -1
}
