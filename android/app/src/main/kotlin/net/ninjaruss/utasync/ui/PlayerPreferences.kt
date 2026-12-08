package net.ninjaruss.utasync.ui

import android.content.Context

class PlayerPreferences(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("utasync", Context.MODE_PRIVATE)

    init {
        // Called before the startup database job: an upgrade keeps the old full-sheet view.
        if (!prefs.contains("focus_lyrics")) {
            prefs.edit().putBoolean("focus_lyrics", !context.getDatabasePath("utasync.db").exists()).apply()
        }
    }

    var focus: Boolean
        get() = prefs.getBoolean("focus_lyrics", true)
        set(value) { prefs.edit().putBoolean("focus_lyrics", value).apply() }

    fun passageFocus(songId: Long): Boolean? = if (prefs.contains("passage_focus_$songId"))
        prefs.getBoolean("passage_focus_$songId", false) else null

    fun setPassageFocus(songId: Long, value: Boolean) {
        prefs.edit().putBoolean("passage_focus_$songId", value).apply()
    }

    var gapMs: Long
        get() = prefs.getLong("practice_gap", 0L).takeIf { it in listOf(0L, 2000L, 5000L) } ?: 0L
        set(value) { require(value in listOf(0L, 2000L, 5000L)); prefs.edit().putLong("practice_gap", value).apply() }

    var manualHintSeen: Boolean
        get() = prefs.getBoolean("manual_follow_hint_seen", false)
        set(value) { prefs.edit().putBoolean("manual_follow_hint_seen", value).apply() }

    var swipeHintDismissed: Boolean
        get() = prefs.getBoolean("lyric_swipe_hint_dismissed", false)
        set(value) { prefs.edit().putBoolean("lyric_swipe_hint_dismissed", value).apply() }
}
