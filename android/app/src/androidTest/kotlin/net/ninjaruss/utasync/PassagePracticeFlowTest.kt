package net.ninjaruss.utasync

import android.content.ComponentName
import android.content.Intent
import android.app.Activity
import android.app.Application
import android.app.UiModeManager
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Bundle
import android.os.SystemClock
import android.view.KeyEvent
import android.view.InputDevice
import android.view.MotionEvent
import android.view.accessibility.AccessibilityNodeInfo
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import net.ninjaruss.utasync.data.*
import androidx.media3.common.Player
import net.ninjaruss.utasync.playback.PlaybackService
import net.ninjaruss.utasync.playback.PracticeSession
import net.ninjaruss.utasync.ui.LINE_WORDS_NOTE
import org.junit.After
import org.junit.Assert.*
import org.junit.Test

/** Real Compose UI -> MediaController -> service and Room, using only original demo lyrics. */
class PassagePracticeFlowTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context get() = instrumentation.targetContext
    private val app get() = context.applicationContext as UtasyncApplication
    private var songId = 0L
    private var fixture: File? = null
    private var controller: MediaController? = null
    private val activity = AtomicReference<Activity>()
    private val lifecycle = object : Application.ActivityLifecycleCallbacks {
        override fun onActivityResumed(a: Activity) { activity.set(a) }
        override fun onActivityCreated(a: Activity, state: Bundle?) = Unit
        override fun onActivityStarted(a: Activity) = Unit
        override fun onActivityPaused(a: Activity) = Unit
        override fun onActivityStopped(a: Activity) = Unit
        override fun onActivitySaveInstanceState(a: Activity, state: Bundle) = Unit
        override fun onActivityDestroyed(a: Activity) = Unit
    }
    private val words = listOf("駅を出て", "雨の匂いがした", "君の声を思い出す", "いつもの帰り道", "明日また会えるかな", "小さく歌って歩く")
    private fun main(block: () -> Unit) = instrumentation.runOnMainSync(block)

    private fun waitFor(description: String, predicate: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 20000
        while (SystemClock.elapsedRealtime() < deadline) {
            if (predicate()) return
            Thread.sleep(100)
        }
        runCatching { screenshot("passage-ui-failure") }
        val root = instrumentation.uiAutomation.rootInActiveWindow
        val detail = if (root?.packageName?.toString() == context.packageName)
            nodes().mapNotNull { it.text?.toString() ?: it.contentDescription?.toString() }.joinToString(" | ")
            else "System window: ${root?.packageName}"
        fail("Timed out: $description\n$detail")
    }

    private fun nodes(): List<AccessibilityNodeInfo> {
        val root = instrumentation.uiAutomation.rootInActiveWindow ?: return emptyList()
        if (root.packageName?.toString() == context.packageName) root.refresh()
        val out = mutableListOf<AccessibilityNodeInfo>()
        fun walk(node: AccessibilityNodeInfo) {
            // Compose snapshots need refreshing after recreation; System UI's remote provider
            // can block for seconds per refresh. Its tree is already obtained afresh above.
            if (node.packageName?.toString() == context.packageName) node.refresh()
            out += node
            for (i in 0 until node.childCount) node.getChild(i)?.let(::walk)
        }
        walk(root)
        return out
    }
    private fun has(text: String) = nodes().any { it.text?.toString() == text }
    private fun click(text: String) {
        waitFor("click $text") {
            var node = nodes().firstOrNull { it.text?.toString() == text && it.isEnabled } ?: return@waitFor false
            while (!node.isClickable) node = node.parent ?: return@waitFor false
            node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        }
    }
    private fun clickDescription(description: String) {
        waitFor("click $description") {
            var node = nodes().firstOrNull { it.contentDescription?.toString() == description && it.isEnabled } ?: return@waitFor false
            while (!node.isClickable) node = node.parent ?: return@waitFor false
            node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        }
    }
    private fun clickPractice() = clickDescription("Open practice controls")
    private fun practiceShows(text: String) = nodes().any { it.text?.toString()?.contains(text) == true }
    private fun back() = instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
    private fun shell(command: String) = android.os.ParcelFileDescriptor.AutoCloseInputStream(
        instrumentation.uiAutomation.executeShellCommand(command)).bufferedReader().use { it.readText() }
    private fun screenshot(name: String) {
        instrumentation.uiAutomation.waitForIdle(200, 3000)
        // Accessibility can reflect a recreated font configuration before its surface is drawn.
        // Wait for a committed frame instead of accidentally capturing the previous window.
        val committed = java.util.concurrent.CountDownLatch(1)
        main {
            val decor = activity.get().window.decorView
            decor.viewTreeObserver.registerFrameCommitCallback { committed.countDown() }
            decor.invalidate()
        }
        assertTrue("screenshot frame must be rendered", committed.await(5, TimeUnit.SECONDS))
        val image = instrumentation.uiAutomation.takeScreenshot()
        val file = File(context.getExternalFilesDir(null), "$name.png")
        file.outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
        image.recycle()
        // Gradle uninstalls test APKs afterwards; keep the images outside their data directories.
        shell("cp ${file.absolutePath} /sdcard/Download/utasync-$name.png")
    }

    private fun launch(timedPassage: Boolean = false, allTimed: Boolean = false, showHint: Boolean = false) = runBlocking {
        app.registerActivityLifecycleCallbacks(lifecycle)
        fixture = File(context.cacheDir, "passage-ui-original.wav")
        val size = 8000 * 2 * 8
        val h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        h.put("RIFF".toByteArray()).putInt(36 + size).put("WAVEfmt ".toByteArray())
        h.putInt(16).putShort(1).putShort(1).putInt(8000).putInt(16000).putShort(2).putShort(16)
        h.put("data".toByteArray()).putInt(size)
        fixture!!.outputStream().use { it.write(h.array()); it.write(ByteArray(size)) }
        context.getSharedPreferences("utasync", 0).edit().putBoolean("focus_lyrics", true)
            .putBoolean("manual_follow_hint_seen", !showHint).putBoolean("lyric_swipe_hint_dismissed", !showHint).commit()
        val dao = app.database.songDao()
        songId = dao.insertSong(SongEntity(title = "Original practice demo", audioUri = fixture!!.toURI().toString(), durationMs = 8000,
            prepareState = PrepareState.OFF, createdAtMs = System.currentTimeMillis()))
        val lines = words.mapIndexed { i, word -> LineEntity(songId, i, word,
            if (allTimed || timedPassage && i in 1..3) i * 1000L else null, null) }
        dao.replaceLines(songId, lines)
        if (timedPassage) {
            dao.upsertUser(AnchorEntity(songId, 2, 2200, "user"))
            app.database.practiceDao().savePassage(PracticePassage(songId, 1, 3, 800, 4000, lyricsFingerprint(lines), fixture!!.toURI().toString()))
        }
        // Some API-35 emulator boots leave System UI's own startup ANR above every app.
        // Only dismiss that identified emulator dialog; an Utasync ANR still fails the test.
        if (has("System UI isn't responding")) click("Close app")
        instrumentation.startActivitySync(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        if (has("System UI isn't responding")) click("Close app")
        click("Original practice demo")
        waitFor("player") { has("Lyrics") }
        var future: com.google.common.util.concurrent.ListenableFuture<MediaController>? = null
        main { future = MediaController.Builder(context, SessionToken(context, ComponentName(context, PlaybackService::class.java))).buildAsync() }
        controller = future!!.get(10, TimeUnit.SECONDS)
        waitFor("prepared audio") { var ready = false; main { ready = controller!!.duration > 0 }; ready }
    }

    @After fun cleanup() = runBlocking {
        controller?.let { main { it.pause(); it.setPlaybackSpeed(1f); PracticeSession.set(it, null); it.release() } }
        if (songId != 0L) app.database.songDao().deleteSong(songId)
        fixture?.delete()
        app.unregisterActivityLifecycleCallbacks(lifecycle)
        Unit
    }

    private fun lyricBounds(): android.graphics.Rect {
        val region = nodes().first { it.contentDescription?.toString() == "Lyrics" }
        return android.graphics.Rect().also(region::getBoundsInScreen)
    }

    private fun swipe(left: Boolean = true, vertical: Boolean = false, bounds: android.graphics.Rect = lyricBounds()) {
        val fromX = bounds.left + bounds.width() * if (left) .72f else .28f
        val toX = bounds.left + bounds.width() * if (left) .28f else .72f
        val fromY = bounds.top + bounds.height() * .55f
        val down = SystemClock.uptimeMillis()
        fun event(action: Int, x: Float, y: Float) {
            val properties = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_FINGER })
            val coordinates = arrayOf(MotionEvent.PointerCoords().apply { this.x = x; this.y = y; pressure = 1f; size = 1f })
            val e = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, 1, properties, coordinates,
                0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0)
            assertTrue(instrumentation.uiAutomation.injectInputEvent(e, false)); e.recycle()
        }
        event(MotionEvent.ACTION_DOWN, fromX, fromY)
        for (i in 1..8) {
            Thread.sleep(20)
            event(MotionEvent.ACTION_MOVE, if (vertical) fromX else fromX + (toX - fromX) * i / 8,
                if (vertical) fromY - bounds.height() * .3f * i / 8 else fromY)
        }
        event(MotionEvent.ACTION_UP, if (vertical) fromX else toX,
            if (vertical) fromY - bounds.height() * .3f else fromY)
        assertTrue("the injected swipe must remain a short gesture", SystemClock.uptimeMillis() - down <= 700)
    }

    private fun selectedForReading(): String? {
        val all = nodes()
        val row = all.firstOrNull { it.stateDescription?.toString() == "Selected for reading; audio position unchanged" } ?: return null
        val bounds = android.graphics.Rect().also(row::getBoundsInScreen)
        // Compose exposes nested word buttons as independent virtual nodes. Inspect the
        // words inside the selected row's actual bounds, not assumed accessibility parents.
        return all.filter { node ->
            val b = android.graphics.Rect().also(node::getBoundsInScreen)
            bounds.contains(b.centerX(), b.centerY())
        }.mapNotNull { it.text?.toString() }.joinToString("")
    }

    @Test fun timedSwipesAndFiveSecondControlsPreservePlayPauseAndNeverOpenWordStudy() = runBlocking {
        launch(allTimed = true)
        clickPractice()
        waitFor("Practice opens without changing repeat") { has("Repeat this line") }
        main { assertNull(PracticeSession.range(controller)); assertFalse(controller!!.playWhenReady) }
        click("Done")
        waitFor("one clear current lyric") { nodes().count { it.stateDescription?.toString() == "Current lyric" } == 1 }
        swipe()
        waitFor("next line at one second, paused") { var yes = false; main { yes = controller!!.currentPosition == 1000L && !controller!!.playWhenReady }; yes }
        assertFalse(has("Words in this line"))
        swipe(left = false)
        waitFor("previous line at zero") { var yes = false; main { yes = controller!!.currentPosition == 0L }; yes }
        swipe(vertical = true)
        main { assertEquals("vertical movement must not step", 0L, controller!!.currentPosition) }
        clickDescription("Forward 5 seconds")
        waitFor("five-second seek") { var yes = false; main { yes = controller!!.currentPosition == 5000L }; yes }
        clickDescription("Rewind 5 seconds")
        waitFor("five-second rewind") { var yes = false; main { yes = controller!!.currentPosition == 0L }; yes }
        val playingBounds = lyricBounds()
        main { controller!!.seekTo(2000); controller!!.play() }
        waitFor("playing third line") { var yes = false; main { yes = controller!!.isPlaying && controller!!.currentPosition in 2000..2500 }; yes }
        swipe(bounds = playingBounds)
        waitFor("playing fourth line after swipe") { var yes = false; main { yes = controller!!.isPlaying && controller!!.currentPosition in 3000..3900 }; yes }
        main { controller!!.pause() }
        assertFalse(has("Words in this line"))
        assertTrue(app.database.songDao().anchors(songId).isEmpty())
        screenshot("controls-timed-current-line")
    }

    @Test fun manualPassageSwipesAndAccessibleNavigationPreservePositionAndRepeat() = runBlocking {
        launch()
        val lines = app.database.songDao().observeLines(songId).first()
        app.database.practiceDao().savePassage(PracticePassage(songId, 1, 3, 1000, 6000,
            lyricsFingerprint(lines), fixture!!.toURI().toString()))
        clickPractice(); click("Resume passage")
        waitFor("manual passage") { practiceShows("Passage · lines 2–4 ▾") }
        click("Lyrics"); click("Focus"); click("Done")
        waitFor("manual selection cue") { selectedForReading() != null }
        var before = 0L
        var original: net.ninjaruss.utasync.playback.PracticeRange? = null
        main { before = controller!!.currentPosition; original = PracticeSession.range(controller) }
        swipe()
        waitFor("swipe selected the third passage line") { selectedForReading()?.contains("君") == true }
        main { assertEquals(before, controller!!.currentPosition); assertEquals(original, PracticeSession.range(controller)); assertFalse(controller!!.playWhenReady) }
        assertFalse(nodes().any { it.stateDescription?.toString() == "Current lyric" })
        val owner = nodes().first { n -> n.actionList.any { it.label?.toString() == "Previous lyric" } }
        assertTrue(owner.performAction(owner.actionList.first { it.label?.toString() == "Previous lyric" }.id))
        waitFor("accessible action selected the previous line") { selectedForReading()?.contains("雨") == true }
        main { assertEquals(before, controller!!.currentPosition); assertEquals(original, PracticeSession.range(controller)) }
        val playingBounds = lyricBounds()
        clickDescription("Play")
        waitFor("manual passage playing") { var yes = false; main { yes = controller!!.isPlaying }; yes }
        swipe(bounds = playingBounds)
        waitFor("playing swipe selected words") { selectedForReading()?.contains("君") == true }
        main { assertTrue(controller!!.playWhenReady); assertEquals(original, PracticeSession.range(controller)) }
        main { controller!!.pause() }
        assertTrue(app.database.songDao().observeLines(songId).first().all { it.startMs == null })
        assertTrue(app.database.songDao().anchors(songId).isEmpty())
        screenshot("controls-manual-selection")
    }

    @Test fun wordStudyResumesOnlyExplicitlyAndRestoresThePassageAfterReplay() = runBlocking {
        launch(timedPassage = true)
        clickPractice(); click("Resume passage")
        waitFor("passage") { practiceShows("Passage · lines 2–4 ▾") }
        var original: net.ninjaruss.utasync.playback.PracticeRange? = null
        main { original = PracticeSession.range(controller); controller!!.seekTo(1200); controller!!.play() }
        waitFor("playing") { var yes = false; main { yes = controller!!.isPlaying }; yes }
        click("Lyrics"); click("Words in this line")
        waitFor("explicit resume offered") { has("Resume song") }
        main { assertFalse(controller!!.playWhenReady); assertEquals(original, PracticeSession.range(controller)) }
        click("Resume song")
        waitFor("explicitly resumed") { var yes = false; main { yes = controller!!.isPlaying && PracticeSession.range(controller) == original }; yes }
        click("Lyrics"); click("Words in this line"); click("Done")
        waitFor("Done closed study") { !has("Words in this line") }
        main { assertFalse("Done never auto-resumes", controller!!.playWhenReady) }
        click("Lyrics"); click("Words in this line")
        waitFor("paused study") { has(LINE_WORDS_NOTE) }
        assertFalse("already-paused study has no resume permission", has("Resume song"))
        back()
        waitFor("Back closed study") { !has("Words in this line") }
        // Hold the known middle line while accessibility navigation opens its study
        // sheet; otherwise a slow emulator can legitimately reach the last line.
        main { controller!!.setPlaybackSpeed(.25f); controller!!.seekTo(1200); controller!!.play() }
        waitFor("playing before replay") { var yes = false; main { yes = controller!!.isPlaying }; yes }
        click("Lyrics"); click("Words in this line")
        waitFor("replay and resume available") { has("Replay line") && has("Resume song") }
        click("Replay line")
        waitFor("one-shot study replay started") { var yes = false; main { yes = PracticeSession.range(controller)?.kind == "study" && controller!!.isPlaying }; yes }
        waitFor("one-shot study replay ended") { var yes = false; main { yes = PracticeSession.range(controller)?.kind == "study" && !controller!!.playWhenReady }; yes }
        click("Resume song")
        waitFor("original practice restored and playing") { var yes = false; main { yes = controller!!.isPlaying && PracticeSession.range(controller) == original }; yes }
        main { controller!!.pause() }
        val old = app.database.songDao().observeLines(songId).first()
        click("Lyrics"); click("Words in this line")
        app.database.songDao().replaceLines(songId, old.map { it.copy(text = "変更した練習文") })
        waitFor("changed words close stale study") { !has("Words in this line") }
        main { assertFalse(controller!!.playWhenReady) }
        clickPractice()
        waitFor("stale saved passage is clearly labelled") { has("Update saved passage") }
        assertFalse(has("Resume passage"))
        click("Done")
    }

    @Test fun swipeHintDismissalPersistsAndSheetExitsRemainVisibleAtLargeType() = runBlocking {
        launch(showHint = true)
        click("Got it")
        assertFalse(has("Tap a nearby line to move through the words. This does not seek the audio."))
        assertTrue(context.getSharedPreferences("utasync", 0).getBoolean("lyric_swipe_hint_dismissed", false))
        val oldActivity = activity.get()
        main { oldActivity.recreate() }
        waitFor("recreated player") { activity.get() != oldActivity && has("Lyrics") }
        assertFalse(has("Swipe left for next line · right for previous"))
        val oldScale = shell("settings get system font_scale").trim()
        try {
            shell("settings put system font_scale 2.0")
            waitFor("large text") { context.resources.configuration.fontScale >= 2f && has("Lyrics") }
            click("Lyrics"); click("Lyric navigation help")
            val done = nodes().first { it.text?.toString() == "Done" }
            val bounds = android.graphics.Rect().also(done::getBoundsInScreen)
            assertTrue("Done stays above the scrolling sheet content", bounds.top >= 0 && bounds.bottom <= context.resources.displayMetrics.heightPixels)
            screenshot("controls-help-large-type")
            click("Done"); clickPractice()
            waitFor("saved-passage empty guidance") { has("Choose a passage to save its words and audio for practice.") }
            assertTrue(has("Done"))
            click("Done")
        } finally {
            shell(if (oldScale == "null") "settings delete system font_scale" else "settings put system font_scale $oldScale")
        }
    }

    @Test fun untimedSongCanBecomeAStoredPracticePassageWithoutAnyLineTiming() = runBlocking {
        launch()
        assertTrue(has("Untimed lyrics"))
        clickPractice(); click("Choose passage")
        waitFor("choose words") { has("Choose words") }
        click(words[0]); click(words[2]); click("Continue")
        waitFor("choose audio") { has("Choose audio") }
        waitFor("two editable boundaries") { nodes().count { it.isEditable } == 2 }
        val fields = nodes().filter { it.isEditable }
        for ((node, value) in fields.zip(listOf("0:01.000", "0:04.000"))) {
            assertTrue(node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,
                Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value) }))
        }
        waitFor("edited boundaries visible") { nodes().filter { it.isEditable }.map { it.text?.toString() } == listOf("0:01.000", "0:04.000") }
        screenshot("passage-audio-editor")
        click("Preview passage")
        waitFor("preview starts") { var yes = false; main { yes = controller!!.isPlaying }; yes }
        waitFor("preview stops and rewinds") {
            var done = false
            main { done = PracticeSession.range(controller)?.kind == "preview" && !controller!!.playWhenReady && controller!!.currentPosition == 1000L }
            done
        }
        click("Save and practice")
        waitFor("stored passage player") { practiceShows("Passage · lines 1–3 ▾") }
        val stored = app.database.practiceDao().observePassage(songId).first()!!
        assertEquals(1000L, stored.startMs); assertEquals(4000L, stored.endMs)
        assertEquals(0, stored.firstLineIndex); assertEquals(2, stored.lastLineIndex)
        assertTrue(app.database.songDao().anchors(songId).isEmpty())
        assertTrue(app.database.songDao().observeLines(songId).first().all { it.startMs == null })
        assertFalse("untimed passage starts with all selected words", nodes().any { n -> n.actionList.any { it.label?.toString() == "Next line" } })
        screenshot("passage-all-selected")
        click("Hide lyrics")
        waitFor("recall prompt") { has("Try this passage from memory") }
        assertFalse("hidden lyric text must leave accessibility tree", nodes().any { it.text?.toString()?.contains("駅") == true })
        screenshot("passage-hidden")
        click("Reveal lyrics")
        click("Lyrics"); click("Focus"); click("Done")
        var before = 0L
        main { before = controller!!.currentPosition }
        waitFor("manual next action") {
            val node = nodes().firstOrNull { n -> n.actionList.any { it.label?.toString() == "Next line" } } ?: return@waitFor false
            node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        }
        main { assertEquals("manual movement must not seek", before, controller!!.currentPosition) }
        clickDescription("Play")
        waitFor("audio playing") { var yes = false; main { yes = controller!!.isPlaying }; yes }
        shell("input keyevent KEYCODE_SLEEP")
        waitFor("display is off") { !context.getSystemService(android.os.PowerManager::class.java).isInteractive }
        try {
            var previous = 0L
            waitFor("service repeats with the screen off") {
                var now = 0L
                main { now = controller!!.currentPosition }
                val wrapped = previous > now
                previous = now
                wrapped
            }
            // A rewind briefly buffers; verify it resumes rather than sampling that seek frame.
            waitFor("screen-off passage resumes after its rewind") { var yes = false; main { yes = controller!!.isPlaying }; yes }
            main { assertTrue(controller!!.isPlaying); controller!!.pause() }
        } finally { shell("input keyevent KEYCODE_WAKEUP"); shell("wm dismiss-keyguard") }
        waitFor("player visible after waking") { has("Lyrics") }
        screenshot("passage-focus-untimed")
        click("Lyrics")
        waitFor("lyrics controls open") { has("View") && has("All lyrics") }
        screenshot("passage-lyrics-controls")
        click("Words in this line")
        waitFor("word sheet") { has("Each word in order, with its meaning. Not a translation.") }
        main { assertFalse(controller!!.playWhenReady) }
        screenshot("passage-context-study")
        waitFor("select word in its line") {
            val node = nodes().firstOrNull { n -> n.actionList.any { it.label?.toString() == "Look up this word" } } ?: return@waitFor false
            node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        }
        waitFor("selected word detail") { has("All words") }
        screenshot("passage-selected-word")
        click("All words")
        click("Replay passage")
        waitFor("study preview starts") { var yes = false; main { yes = controller!!.isPlaying && PracticeSession.range(controller)?.kind == "study" }; yes }
        waitFor("study preview ends once") { var yes = false; main { yes = !controller!!.playWhenReady && controller!!.currentPosition == 4000L }; yes }
        click("Done")
        waitFor("practice restored after study") { practiceShows("Passage · lines 1–3 ▾") }
        clickPractice(); clickDescription("Repeat practice")
        waitFor("repeat disabled in practice") { has("Repeat off") }
        main { assertFalse(PracticeSession.range(controller)!!.repeat) }
        clickDescription("Repeat practice")
        waitFor("repeat enabled in practice") { has("Repeat on") }
        click("Show whole song")
        waitFor("saved passage remains available") { practiceShows("Saved passage") }
        assertEquals(stored, app.database.practiceDao().observePassage(songId).first())
    }

    @Test fun fullyTimedPassageFollowsInsideAnOtherwiseUntimedSongAndPreservesItsPin() = runBlocking {
        launch(timedPassage = true)
        clickPractice(); click("Resume passage")
        waitFor("passage ready") { practiceShows("Passage · lines 2–4 ▾") }
        assertFalse(has("Untimed lyrics"))
        val pin = app.database.songDao().anchors(songId).single()
        clickDescription("Play")
        waitFor("playing selected words") { var ok = false; main { ok = controller!!.isPlaying && controller!!.currentPosition >= 2300 }; ok }
        click("Lyrics"); click("Words in this line")
        waitFor("word sheet") { has("Each word in order, with its meaning. Not a translation.") }
        main { assertFalse(controller!!.playWhenReady) }
        assertEquals(pin, app.database.songDao().anchors(songId).single())
        back()
        screenshot("passage-focus-timed")
        // The engine follows the selected passage, but never relabels the entire song synced.
        val all = app.database.songDao().observeLines(songId).first()
        assertEquals(Readiness.WORDS_ONLY, readinessOf(PrepareState.OFF, all.size, 3))
    }

    @Test fun timingOnlyTheSelectedPassagePreservesPinsOutsideIt() = runBlocking {
        launch()
        val dao = app.database.songDao()
        dao.upsertUser(AnchorEntity(songId, 5, 6500, "user"))
        val outside = dao.anchors(songId).single()
        val lines = dao.observeLines(songId).first()
        app.database.practiceDao().savePassage(PracticePassage(songId, 1, 3, 1000, 4000,
            lyricsFingerprint(lines), fixture!!.toURI().toString()))
        clickPractice(); click("Resume passage")
        waitFor("passage") { practiceShows("Passage · lines 2–4 ▾") }
        clickPractice(); click("Time these lines")
        waitFor("scoped capture") { has("Time these lines") && has("TAP") }
        waitFor("capture range ready") { var yes = false; main { yes = PracticeSession.range(controller)?.kind == "capture" }; yes }
        for (ms in listOf(1500L, 2500L, 3500L)) {
            main { controller!!.seekTo(ms) }
            click("TAP")
        }
        click("Save (3)")
        waitFor("practice restored") { practiceShows("Passage · lines 2–4 ▾") }
        waitFor("selected lines follow") { !has("Untimed lyrics") }
        val pins = dao.anchors(songId)
        assertEquals(listOf(1, 2, 3, 5), pins.map { it.lineIndex })
        assertEquals(listOf(1500L, 2500L, 3500L), pins.take(3).map { it.timeMs })
        assertEquals(outside, pins.last())
        assertTrue(dao.observeLines(songId).first().all { it.startMs == null })
    }

    @Test fun finalLineRepeatsWithScreenOffAndLockScreenCommandCanToggleIt() = runBlocking {
        launch()
        val dao = app.database.songDao()
        dao.replaceLines(songId, dao.observeLines(songId).first().mapIndexed { i, line ->
            line.copy(startMs = if (i == 5) 6500L else i * 1000L)
        })
        waitFor("fully timed sheet") { !has("Untimed lyrics") }
        main { controller!!.seekTo(6500) }
        clickPractice(); click("Repeat this line")
        waitFor("last line target") { var yes = false; main { yes = PracticeSession.range(controller)?.let { it.kind == "line" && it.startMs == 6500L && it.endMs == 8000L } == true }; yes }
        main {
            assertTrue("session exposes Repeat to external player controls", controller!!.availableSessionCommands.contains(
                androidx.media3.session.SessionCommand(PracticeSession.TOGGLE, Bundle.EMPTY)))
            assertTrue("notification layout includes Repeat", controller!!.customLayout.any { it.sessionCommand?.customAction == PracticeSession.TOGGLE })
        }
        clickDescription("Play")
        waitFor("foreground screen stays awake") {
            var awake = false
            main {
                fun held(view: android.view.View): Boolean = view.keepScreenOn ||
                    (view is android.view.ViewGroup && (0 until view.childCount).any { held(view.getChildAt(it)) })
                awake = held(activity.get().window.decorView)
            }
            awake
        }
        shell("input keyevent KEYCODE_SLEEP")
        waitFor("display is off") { !context.getSystemService(android.os.PowerManager::class.java).isInteractive }
        try {
            var previous = 0L
            var wraps = 0
            waitFor("final line loops twice past EOF with screen off") {
                var now = 0L
                main { now = controller!!.currentPosition }
                if (previous > now) wraps++
                previous = now
                wraps >= 2
            }
            assertTrue("repeat owns a CPU wake lock", shell("dumpsys power").substringAfter("Wake Locks:").substringBefore("Suspend Blockers:").contains("utasync:practice-repeat"))
            shell("input keyevent KEYCODE_WAKEUP"); shell("wm dismiss-keyguard")
            shell("cmd statusbar expand-notifications")
            var repeatAction: AccessibilityNodeInfo? = null
            waitFor("system media notification Repeat action") {
                repeatAction = instrumentation.uiAutomation.rootInActiveWindow
                    ?.findAccessibilityNodeInfosByText("Turn line repeat off")
                    ?.firstOrNull { it.contentDescription?.toString() == "Turn line repeat off" }
                repeatAction != null
            }
            shell("screencap -p /sdcard/Download/utasync-notification-repeat.png")
            assertTrue("actual system Repeat button performs its action", repeatAction!!.performAction(AccessibilityNodeInfo.ACTION_CLICK))
            waitFor("notification toggle disables repeat") { var yes = false; main { yes = PracticeSession.range(controller)?.repeat == false }; yes }
            waitFor("normal song stops at EOF") { var yes = false; main { yes = controller!!.playbackState == Player.STATE_ENDED && !controller!!.playWhenReady }; yes }
            assertFalse("paused/ended practice releases its wake lock", shell("dumpsys power").substringAfter("Wake Locks:").substringBefore("Suspend Blockers:").contains("utasync:practice-repeat"))
            main { controller!!.play() }
            waitFor("play after EOF restarts the whole song") { var yes = false; main { yes = controller!!.isPlaying && controller!!.currentPosition < 1000 }; yes }
            main { controller!!.pause() }
        } finally { shell("input keyevent KEYCODE_WAKEUP"); shell("wm dismiss-keyguard"); shell("cmd statusbar collapse") }
        waitFor("player returns") { has("Lyrics") }
        clickPractice(); click("Repeat whole song")
        waitFor("explicit song repeat") { practiceShows("Whole song ▾ · on") }
        main { controller!!.seekTo(7500); controller!!.play() }
        waitFor("whole-song repeat restarts") { var yes = false; main { yes = controller!!.isPlaying && controller!!.currentPosition < 1000 }; yes }
        main { controller!!.pause() }
        clickPractice(); clickDescription("Repeat practice"); click("Done")
        main { controller!!.seekTo(7900); controller!!.play() }
        waitFor("finished message") { has("Song finished") }
        screenshot("song-finished")
        clickDescription("Replay song")
        waitFor("replay button starts from beginning") { var yes = false; main { yes = controller!!.isPlaying && controller!!.currentPosition < 1000 }; yes }
    }

    @Test fun focusRemainsUsableInLandscapeDarkModeAndLargeType() {
        launch()
        // Original long phrase exercises actual ruby wrapping at the larger Focus scale.
        runBlocking {
            val dao = app.database.songDao()
            val lines = dao.observeLines(songId).first()
            dao.replaceLines(songId, lines.mapIndexed { i, line ->
                if (i == 0) line.copy(text = "君の声を思い出していつもの帰り道を歩く") else line
            })
        }
        waitFor("long phrase displayed") { nodes().any { it.text?.toString()?.contains("歩く") == true } }
        main { activity.get().requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE }
        waitFor("landscape player") { context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE && has("Lyrics") }
        screenshot("focus-landscape")
        main { activity.get().requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT }
        waitFor("portrait player") { context.resources.configuration.orientation == Configuration.ORIENTATION_PORTRAIT && has("Lyrics") }
        val mode = context.getSystemService(UiModeManager::class.java)
        val oldScale = shell("settings get system font_scale").trim()
        try {
            main { mode.setApplicationNightMode(UiModeManager.MODE_NIGHT_YES) }
            waitFor("dark player") { context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES && has("Lyrics") }
            screenshot("focus-dark")
            val oldTitleBounds = android.graphics.Rect()
            nodes().first { it.text?.toString() == "Original practice demo" }.getBoundsInScreen(oldTitleBounds)
            shell("settings put system font_scale 2.0")
            waitFor("large-type player") {
                val title = nodes().firstOrNull { it.text?.toString() == "Original practice demo" } ?: return@waitFor false
                val bounds = android.graphics.Rect().also(title::getBoundsInScreen)
                context.resources.configuration.fontScale >= 2f && has("Lyrics") && bounds.height() > oldTitleBounds.height()
            }
            screenshot("focus-large-type")
            click("Lyrics")
            waitFor("large-type controls") { has("All lyrics") }
            screenshot("lyrics-controls-large-type")
        } finally {
            shell(if (oldScale == "null") "settings delete system font_scale" else "settings put system font_scale $oldScale")
            main { mode.setApplicationNightMode(UiModeManager.MODE_NIGHT_AUTO) }
        }
    }
}
