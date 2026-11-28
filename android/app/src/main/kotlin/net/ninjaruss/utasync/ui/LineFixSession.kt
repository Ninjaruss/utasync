package net.ninjaruss.utasync.ui

import net.ninjaruss.utasync.data.AnchorEntity

/**
 * One correction made in "Fix timing": which line was re-timed, and exactly what that line
 * had before, so undoing restores the state rather than guessing at it.
 *
 * [previous] is null when the line had no pin at all — undoing then means **removing** the
 * pin, not writing a different one, so the line falls back to its computed time.
 */
data class LineFix(val lineIndex: Int, val previous: AnchorEntity?)

/**
 * The undo stack for one pass of "Fix timing". Pure state: it decides nothing about the
 * database and writes nothing, so the rule "undo puts back exactly what was there" can be
 * read and tested here rather than inferred from a composable.
 *
 * A stack rather than a single step, because fixing the same line twice must undo one step
 * at a time: the second undo has to restore what was there before the *first* fix, not the
 * value the first fix wrote.
 *
 * The previous anchor is kept whole, [AnchorEntity.source] included. Restoring an "auto"
 * pin as a "user" one would quietly promote a computed time to a hand-placed one, which
 * outranks every later automatic write (ADR-0002) — an undo that leaves the song in a
 * state the user never chose.
 */
class LineFixSession {
    private val history = mutableListOf<LineFix>()

    /** Corrections still standing in this pass. Shown to the user, so it follows undo. */
    val count: Int get() = history.size

    val canUndo: Boolean get() = history.isNotEmpty()

    /** Remembers a correction about to be written to [lineIndex], over [previous]. */
    fun record(lineIndex: Int, previous: AnchorEntity?) {
        history.add(LineFix(lineIndex, previous))
    }

    /** The most recent correction, removed from the stack; null when there is none. */
    fun undoLast(): LineFix? = history.removeLastOrNull()

    /** Forgets this pass. The song is untouched: what was written stays written. */
    fun clear() = history.clear()
}

/**
 * What the player says while "Fix timing" is on. It states the gesture, because a mode whose
 * rule is not on screen is a mode the user has to guess at, and then what has been changed —
 * so that leaving the mode is never a question of "did that do anything?".
 */
fun fixTimingHint(fixCount: Int): String = when (fixCount) {
    0 -> "Play, and tap a line the moment it starts to set its time."
    1 -> "1 line re-timed. Tap another, or Undo."
    else -> "$fixCount lines re-timed. Tap another, or Undo."
}

/**
 * What the player says after moving every line at once. The size and the direction are
 * both stated, because a whole-song shift changes every line the user can see, and one
 * that reported only "done" would leave them hunting through the song to find out what
 * happened.
 */
fun shiftAllNotice(appliedMs: Long): String = when {
    appliedMs == 0L -> "These lines are already where you are."
    appliedMs > 0 -> "All lines moved ${seconds(appliedMs)} later. Undo shift puts them back."
    else -> "All lines moved ${seconds(-appliedMs)} earlier. Undo shift puts them back."
}

/** Tenths of a second, which is as fine as anyone can place a tap by ear. */
private fun seconds(ms: Long): String = "${ms / 1000}.${(ms % 1000) / 100} s"
