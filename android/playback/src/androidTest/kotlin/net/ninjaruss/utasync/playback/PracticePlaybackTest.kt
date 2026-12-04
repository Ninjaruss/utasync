package net.ninjaruss.utasync.playback

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.SystemClock
import android.util.Log
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicBoolean
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class PracticePlaybackTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context: Context get() = instrumentation.targetContext
    private lateinit var raw: ExoPlayer
    private lateinit var owner: PracticePlayback
    private lateinit var audioFile: File
    private val waiting = AtomicBoolean(false)
    private fun main(block: () -> Unit) = instrumentation.runOnMainSync(block)

    @Before fun setup() {
        audioFile = File(context.cacheDir, "practice-synthetic.wav")
        val dataSize = 8000 * 2 * 3
        val h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        h.put("RIFF".toByteArray()).putInt(36 + dataSize).put("WAVEfmt ".toByteArray())
        h.putInt(16).putShort(1).putShort(1).putInt(8000).putInt(16000).putShort(2).putShort(16)
        h.put("data".toByteArray()).putInt(dataSize)
        audioFile.outputStream().use { it.write(h.array()); it.write(ByteArray(dataSize)) }
        main {
            raw = ExoPlayer.Builder(context).build()
            owner = PracticePlayback(context, raw) { _, gap -> waiting.set(gap) }
            raw.setMediaItem(MediaItem.Builder().setMediaId("demo").setUri(audioFile.toURI().toString()).build())
            raw.prepare()
        }
        until { raw.playbackState == Player.STATE_READY }
    }

    @After fun teardown() {
        main { owner.release(); raw.release() }
        audioFile.delete()
    }

    private fun until(condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 10000
        while (SystemClock.elapsedRealtime() < deadline) {
            var done = false
            main { done = condition() }
            if (done) return
            Thread.sleep(20)
        }
        fail("playback condition timed out")
    }

    private fun start(repeat: Boolean = true, gap: Long = 0) = main {
        assertTrue(owner.setRange(PracticeRange("demo", 200, 600, repeat, gap)))
        owner.player.play()
    }

    @Test fun repeatsWithoutAnyUiFrameClockAndLogsBoundaryOvershoot() {
        var wraps = 0
        val overshoot = mutableListOf<Long>()
        main { raw.addListener(object : Player.Listener {
            override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
                if (oldPosition.positionMs >= 600 && newPosition.positionMs == 200L) {
                    wraps++; overshoot += oldPosition.positionMs - 600
                }
            }
        }) }
        start()
        until { wraps >= 3 }
        Log.i("PassageSpike", "API${android.os.Build.VERSION.SDK_INT} repeat boundary overshootMs=$overshoot")
        main { assertEquals("demo", owner.range?.mediaId) }
    }

    @Test fun repeatOffStopsAtTheRangeEndAndPlayRestartsAtItsStart() {
        start(repeat = false)
        until { !raw.playWhenReady && raw.currentPosition == 600L }
        main { owner.player.play() }
        until { raw.isPlaying && raw.currentPosition in 200L..599L }
    }

    @Test fun pauseDuringGapNeverRestartsLater() {
        start(gap = 2000)
        until { waiting.get() }
        main { owner.player.pause() }
        Thread.sleep(2300)
        main { assertFalse(raw.playWhenReady); assertFalse(waiting.get()) }
    }

    @Test fun aUserSeekCancelsTheGapAndClampsToThePassage() {
        start(gap = 2000)
        until { waiting.get() }
        main { owner.player.seekTo(5000) }
        Thread.sleep(2300)
        main { assertFalse(raw.playWhenReady); assertEquals(600L, raw.currentPosition) }
    }

    @Test fun headsetRemovalCancelsPendingResume() {
        start(gap = 2000)
        until { waiting.get() }
        // This is a protected SYSTEM broadcast: an ordinary app cannot forge it. Use the
        // rooted emulator's system path to exercise the real receiver, not an app-only fake.
        org.junit.Assume.assumeTrue(android.os.Build.HARDWARE.contains("ranchu"))
        val descriptor = instrumentation.uiAutomation.executeShellCommand(
            "su 0 am broadcast -a android.media.AUDIO_BECOMING_NOISY -p ${context.packageName}")
        val output = android.os.ParcelFileDescriptor.AutoCloseInputStream(descriptor).bufferedReader().use { it.readText() }
        assertTrue(output, output.contains("Broadcast completed"))
        until { !waiting.get() }
        Thread.sleep(2300)
        main { assertFalse(raw.playWhenReady) }
    }

    @Test fun audioFocusLossDuringGapCancelsPendingResume() {
        start(gap = 2000)
        until { waiting.get() }
        val manager = context.getSystemService(AudioManager::class.java)
        val competing = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build())
            .setOnAudioFocusChangeListener { }.build()
        try {
            main { assertEquals(AudioManager.AUDIOFOCUS_REQUEST_GRANTED, manager.requestAudioFocus(competing)) }
            until { !waiting.get() }
            Thread.sleep(2300)
            main { assertFalse(raw.playWhenReady) }
        } finally { main { manager.abandonAudioFocusRequest(competing) } }
    }
    @Test fun lineRepeatOffContinuesPastItsBoundaryAndStopsAtSongEnd() {
        main {
            assertTrue(owner.setRange(PracticeRange("demo", 200, 600, kind = "line", repeat = false)))
            owner.player.play()
        }
        until { raw.currentPosition > 700 && raw.isPlaying }
        until { raw.playbackState == Player.STATE_ENDED && !raw.playWhenReady }
        main { owner.player.play() }
        until { raw.isPlaying && raw.currentPosition < 500 }
    }

    @Test fun finalLineWithGapRepeatsAtEofAndPauseReleasesWakeLock() {
        main {
            assertTrue(owner.setRange(PracticeRange("demo", 2600, 3000, kind = "line", gapMs = 2000)))
            owner.player.play()
        }
        until { waiting.get() }
        val output = android.os.ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand("dumpsys power"))
            .bufferedReader().use { it.readText() }
        assertTrue(output.substringAfter("Wake Locks:").substringBefore("Suspend Blockers:").contains("utasync:practice-repeat"))
        until { !waiting.get() && raw.isPlaying && raw.currentPosition in 2600L..2999L }
        main { owner.player.pause() }
        Thread.sleep(2300)
        main { assertFalse(raw.playWhenReady) }
        val paused = android.os.ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand("dumpsys power"))
            .bufferedReader().use { it.readText() }
        assertFalse(paused.substringAfter("Wake Locks:").substringBefore("Suspend Blockers:").contains("utasync:practice-repeat"))
    }

    @Test fun lineToggleRetargetsTheCurrentLineAfterRepeatWasTurnedOff() {
        main {
            assertTrue(owner.setLines(LineRepeatMap("demo", listOf(0, 1000, 2000), listOf(4, 7, 10))))
            owner.player.seekTo(500)
            assertTrue(owner.toggleRepeat())
            assertEquals(4, owner.range?.firstLine)
            assertTrue(owner.toggleRepeat())
            owner.player.seekTo(2200)
            assertTrue(owner.toggleRepeat())
            assertEquals(10, owner.range?.firstLine)
            assertEquals(3000L, owner.range?.endMs)
        }
    }

    @Test fun playbackErrorCancelsRepeatWithoutLeavingWakeLockHeld() {
        main {
            owner.setRange(PracticeRange("demo", 200, 600))
            raw.setMediaItem(MediaItem.Builder().setMediaId("demo").setUri("file:///missing-practice.wav").build())
            raw.prepare()
            owner.player.play()
        }
        until { raw.playerError != null }
        main { assertFalse(raw.playWhenReady) }
        val power = android.os.ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand("dumpsys power"))
            .bufferedReader().use { it.readText() }
        assertFalse(power.substringAfter("Wake Locks:").substringBefore("Suspend Blockers:").contains("utasync:practice-repeat"))
    }

    @Test fun notificationCannotTurnPreviewOrCaptureIntoARepeatLoop() {
        main {
            for (kind in listOf("preview", "study", "capture")) {
                val task = PracticeRange("demo", 200, 600, repeat = false, kind = kind)
                assertTrue(owner.setRange(task))
                assertNull(owner.repeatTarget())
                assertFalse(owner.toggleRepeat())
                assertEquals(task, owner.range)
            }
        }
    }

    @Test fun invalidReplacementMapDoesNotKeepOfferingOldLineBoundaries() {
        main {
            assertTrue(owner.setLines(LineRepeatMap("demo", listOf(0, 1000), listOf(0, 1))))
            owner.player.seekTo(1200)
            assertEquals("line", owner.repeatTarget()?.kind)
            assertFalse(owner.setLines(LineRepeatMap("demo", listOf(0, 5000), listOf(0, 1))))
            assertEquals("song", owner.repeatTarget()?.kind)
        }
    }

    @Test fun turningPassageRepeatOffDuringGapDoesNotStartAnExtraPass() {
        start(gap = 2000)
        until { waiting.get() }
        main { assertTrue(owner.toggleRepeat()) }
        Thread.sleep(2300)
        main { assertFalse(raw.playWhenReady); assertFalse(waiting.get()); assertFalse(owner.range!!.repeat) }
    }

    @Test fun turningFinalLineRepeatOffDuringGapDoesNotRestartTheWholeSong() {
        main {
            owner.setRange(PracticeRange("demo", 2600, 3000, kind = "line", gapMs = 2000))
            owner.player.play()
        }
        until { waiting.get() }
        main { assertTrue(owner.toggleRepeat()) }
        until { raw.playbackState == Player.STATE_ENDED && !raw.playWhenReady }
        var endPosition = 0L
        main { endPosition = raw.currentPosition }
        Thread.sleep(2300)
        main { assertFalse(raw.playWhenReady); assertEquals(endPosition, raw.currentPosition) }
    }

    @Test fun oneShotPassageAtEofFinishesAndNextPlayReturnsToItsStart() {
        main {
            owner.setRange(PracticeRange("demo", 2600, 3000, repeat = false))
            owner.player.play()
        }
        until { raw.playbackState == Player.STATE_ENDED && !raw.playWhenReady }
        main { owner.player.play() }
        until { raw.isPlaying && raw.currentPosition in 2600L..2999L }
    }

}
