package net.ninjaruss.utasync.ui

/** Editable song-relative position. No floating-point rounding or locale-dependent decimals. */
fun passageTimeText(ms: Long?): String = ms?.let {
    "${it / 60000}:${((it / 1000) % 60).toString().padStart(2, '0')}.${(it % 1000).toString().padStart(3, '0')}"
} ?: ""

fun parsePassageTime(text: String): Long? {
    val match = Regex("^(\\d+):([0-5]\\d)(?:\\.(\\d{1,3}))?$").matchEntire(text.trim()) ?: return null
    val minutes = match.groupValues[1].toLongOrNull() ?: return null
    val seconds = match.groupValues[2].toLong()
    val millis = match.groupValues[3].padEnd(3, '0').toLong()
    return runCatching { Math.addExact(Math.multiplyExact(minutes, 60000), seconds * 1000 + millis) }.getOrNull()
}
