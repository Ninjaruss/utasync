package net.ninjaruss.utasync.playback

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.PowerManager
import androidx.core.content.ContextCompat
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer

/** The service, not a Compose frame loop, owns boundaries and cancellable repeat gaps. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal class PracticePlayback(
    private val context: Context,
    private val raw: ExoPlayer,
    private val publish: (PracticeRange?, Boolean) -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    var range: PracticeRange? = null
        private set
    private var gapDeadline: Long? = null
    private var released = false
    private var lineMap: LineRepeatMap? = null
    val isWaiting: Boolean get() = gapDeadline != null
    private val loopWakeLock = context.getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "utasync:practice-repeat").apply { setReferenceCounted(false) }
    // Off means play the whole song normally for line/song repeat; a selected passage still
    // plays to its own end once. Retain the target so lock-screen toggles can turn it on again.
    private val activeRange: PracticeRange?
        get() = range?.takeUnless { !it.repeat && it.kind in listOf("line", "song") }

    private fun syncWakeLock() {
        val needed = !released && range?.repeat == true && (raw.playWhenReady || isWaiting)
        if (needed && !loopWakeLock.isHeld) loopWakeLock.acquire()
        else if (!needed && loopWakeLock.isHeld) loopWakeLock.release()
    }
    private val audio = context.getSystemService(AudioManager::class.java)
    private val gapFocus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(android.media.AudioAttributes.Builder()
            .setUsage(android.media.AudioAttributes.USAGE_MEDIA).build())
        .setOnAudioFocusChangeListener({ if (it <= 0 && gapDeadline != null) player.pause() }, handler)
        .build()
    private val noisy = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (isInitialStickyBroadcast) return
            if (intent.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY ||
                (intent.action == Intent.ACTION_HEADSET_PLUG && intent.getIntExtra("state", -1) == 0)) {
                player.pause()
            }
        }
    }

    val player: Player = object : ForwardingPlayer(raw) {
        override fun play() {
            cancelGap()
            val r = activeRange
            if (r != null) {
                if (raw.playbackState == Player.STATE_ENDED || raw.currentPosition < r.startMs || raw.currentPosition >= r.endMs) raw.seekTo(r.startMs)
            } else if (raw.playbackState == Player.STATE_ENDED || (raw.duration > 0 && raw.currentPosition >= raw.duration)) {
                raw.seekTo(0L)
            }
            raw.play(); syncWakeLock(); schedule()
        }
        override fun pause() { cancelGap(); raw.pause(); syncWakeLock() }
        override fun setPlayWhenReady(playWhenReady: Boolean) { if (playWhenReady) play() else pause() }
        override fun seekTo(positionMs: Long) {
            cancelGap()
            val target = activeRange?.let { positionMs.coerceIn(it.startMs, it.endMs) } ?: positionMs
            if (target == activeRange?.endMs) raw.pause()
            raw.seekTo(target); syncWakeLock(); schedule()
        }
        override fun seekTo(mediaItemIndex: Int, positionMs: Long) {
            if (mediaItemIndex == raw.currentMediaItemIndex) seekTo(positionMs)
            else { setRange(null); raw.seekTo(mediaItemIndex, positionMs) }
        }
        override fun seekToDefaultPosition() { seekTo(0L) }
        override fun seekToDefaultPosition(mediaItemIndex: Int) { seekTo(mediaItemIndex, 0L) }
        override fun seekBack() { seekTo(raw.currentPosition - raw.seekBackIncrement) }
        override fun seekForward() { seekTo(raw.currentPosition + raw.seekForwardIncrement) }
        override fun stop() { setRange(null); raw.stop(); syncWakeLock() }
        override fun clearMediaItems() { setRange(null); raw.clearMediaItems(); syncWakeLock() }
    }

    init {
        ContextCompat.registerReceiver(context, noisy, IntentFilter().apply {
            addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY); addAction(Intent.ACTION_HEADSET_PLUG)
        }, ContextCompat.RECEIVER_NOT_EXPORTED)
        raw.addListener(object : Player.Listener {
            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                if (mediaItem?.mediaId != lineMap?.mediaId) lineMap = null
                if (mediaItem?.mediaId != range?.mediaId) setRange(null)
            }
            override fun onIsPlayingChanged(isPlaying: Boolean) { if (isPlaying) schedule() }
            override fun onPlayerError(error: androidx.media3.common.PlaybackException) { player.pause() }
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED && activeRange == null) raw.pause()
                syncWakeLock(); schedule()
                publish(range, isWaiting)
            }
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                if (!playWhenReady && reason != Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST) cancelGap()
                syncWakeLock()
            }
        })
    }

    fun setLines(map: LineRepeatMap): Boolean {
        if (map.mediaId != raw.currentMediaItem?.mediaId) return false
        val valid = map.valid(raw.duration)
        // A rejected replacement must not leave old line boundaries offered by system controls.
        lineMap = map.takeIf { valid }
        publish(range, isWaiting)
        return valid
    }

    fun repeatTarget(): PracticeRange? {
        // Preview, study and tap-capture are bounded tasks, not repeat modes. External controls
        // must not turn a one-shot preview into a loop or change capture behavior.
        range?.let { return it.takeIf { value -> value.kind in listOf("line", "passage", "song") } }
        return lineMap?.at(raw.currentPosition, raw.duration) ?:
            raw.currentMediaItem?.takeIf { raw.duration > 0 }?.let { PracticeRange(it.mediaId, 0, raw.duration, kind = "song") }
    }

    fun toggleRepeat(): Boolean {
        val current = range
        val target = if (current?.kind == "line" && !current.repeat)
            lineMap?.at(raw.currentPosition, raw.duration)?.copy(gapMs = current.gapMs) ?: current else repeatTarget()
        val wasWaiting = isWaiting
        val accepted = target?.let { setRange(it.copy(repeat = current?.repeat != true)) } ?: false
        if (accepted && wasWaiting) {
            when {
                target?.kind == "passage" && target.endMs < raw.duration -> raw.seekTo(target.endMs)
                raw.playbackState == Player.STATE_ENDED -> raw.pause()
                else -> raw.play() // Do not use play(): its EOF action intentionally restarts at 0.
            }
            syncWakeLock(); schedule()
        }
        return accepted
    }

    fun setRange(value: PracticeRange?): Boolean {
        if (value != null && (value.startMs < 0 || value.endMs <= value.startMs || value.mediaId != raw.currentMediaItem?.mediaId ||
                raw.duration <= 0 || value.endMs > raw.duration)) return false
        cancelGap()
        range = value
        publish(range, false)
        syncWakeLock(); schedule()
        return true
    }

    private fun cancelGap() {
        handler.removeCallbacks(tick)
        if (gapDeadline != null) {
            gapDeadline = null
            audio.abandonAudioFocusRequest(gapFocus)
            publish(range, false)
        }
        syncWakeLock()
    }

    private fun schedule() {
        handler.removeCallbacks(tick)
        if (activeRange != null && (raw.playWhenReady || gapDeadline != null)) handler.post(tick)
    }

    private val tick = object : Runnable {
        override fun run() {
            val r = activeRange ?: return
            val deadline = gapDeadline
            if (deadline != null) {
                if (SystemClock.elapsedRealtime() >= deadline) {
                    cancelGap(); raw.seekTo(r.startMs); raw.play()
                }
            } else if (raw.playWhenReady && (raw.playbackState == Player.STATE_ENDED ||
                    (r.endMs < raw.duration && raw.currentPosition >= r.endMs))) {
                // At EOF let the decoder finish naturally. Seeking to duration can land one
                // millisecond before it and leave READY instead of ENDED.
                if (!r.repeat) {
                    raw.pause()
                    if (r.kind == "preview") raw.seekTo(r.startMs)
                    else if (r.endMs < raw.duration) raw.seekTo(r.endMs)
                } else if (r.gapMs == 0L) {
                    raw.seekTo(r.startMs); raw.play()
                } else {
                    raw.pause()
                    if (audio.requestAudioFocus(gapFocus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
                        gapDeadline = SystemClock.elapsedRealtime() + r.gapMs
                        publish(r, true)
                    }
                }
            }
            // A scheduling cadence, not an alignment tolerance; measured in the passage spike.
            handler.removeCallbacks(this)
            syncWakeLock()
            if (activeRange != null && (raw.playWhenReady || gapDeadline != null)) handler.postDelayed(this, 20L)
        }
    }

    fun release() {
        released = true
        cancelGap()
        if (loopWakeLock.isHeld) loopWakeLock.release()
        context.unregisterReceiver(noisy)
    }
}
