package net.ninjaruss.utasync.playback

import android.content.Intent
import android.os.Bundle
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import androidx.media3.session.CommandButton
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

/**
 * Owns the one ExoPlayer. Media3 promotes it to a foreground service with a media
 * notification while playing, which gives background playback and lock-screen controls.
 * The UI talks to it only through a MediaController ([PlayerConnection]).
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class PlaybackService : MediaSessionService() {
    private var session: MediaSession? = null
    private var practice: PracticePlayback? = null
    private val generation = java.util.UUID.randomUUID().toString()

    private fun publishRepeatButton() {
        val owner = practice ?: return
        val target = owner.repeatTarget()
        val mode = when (target?.kind) { "line" -> "line"; "passage" -> "passage"; else -> "song" }
        val button = CommandButton.Builder().setDisplayName(if (target?.repeat == true && owner.range != null)
            "Turn $mode repeat off" else "Repeat $mode")
            .setIconResId(R.drawable.ic_repeat)
            .setSessionCommand(SessionCommand(PracticeSession.TOGGLE, Bundle.EMPTY))
            .setEnabled(target != null).build()
        session?.setCustomLayout(listOf(button))
    }

    override fun onCreate() {
        super.onCreate()
        val player = ExoPlayer.Builder(this)
            .setWakeMode(C.WAKE_MODE_LOCAL)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build(),
                /* handleAudioFocus = */ true,
            )
            .setHandleAudioBecomingNoisy(true)
            .build()
        val owner = PracticePlayback(this, player) { range, waiting ->
            session?.setSessionExtras(Bundle().apply {
                putString(PracticeSession.GENERATION, generation)
                range?.let { putBundle(PracticeSession.RANGE, it.toBundle()) }
                putBoolean(PracticeSession.WAITING, waiting)
            })
            publishRepeatButton()
        }
        practice = owner
        session = MediaSession.Builder(this, owner.player).setCallback(object : MediaSession.Callback {
            override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
                val base = super.onConnect(session, controller)
                val commands = base.availableSessionCommands.buildUpon()
                commands.add(SessionCommand(PracticeSession.TOGGLE, Bundle.EMPTY))
                if (controller.packageName == packageName) {
                    commands.add(SessionCommand(PracticeSession.SET, Bundle.EMPTY))
                    commands.add(SessionCommand(PracticeSession.CLEAR, Bundle.EMPTY))
                    commands.add(SessionCommand(PracticeSession.LINES, Bundle.EMPTY))
                }
                return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                    .setAvailableSessionCommands(commands.build()).build()
            }

            override fun onCustomCommand(session: MediaSession, controller: MediaSession.ControllerInfo,
                customCommand: SessionCommand, args: Bundle): ListenableFuture<SessionResult> {
                val accepted = when (customCommand.customAction) {
                    PracticeSession.SET -> PracticeRange.fromBundle(args)?.let(owner::setRange) ?: false
                    PracticeSession.CLEAR -> owner.setRange(null)
                    PracticeSession.TOGGLE -> owner.toggleRepeat()
                    PracticeSession.LINES -> {
                        val id = args.getString("mediaId")
                        val starts = args.getLongArray("starts")
                        val keys = args.getIntArray("keys")
                        if (id == null || starts == null || keys == null) false else
                            owner.setLines(LineRepeatMap(id, starts.toList(), keys.toList(), args.getLong("gap")))
                    }
                    else -> false
                }
                return Futures.immediateFuture(SessionResult(if (accepted) SessionResult.RESULT_SUCCESS else SessionResult.RESULT_ERROR_BAD_VALUE))
            }
        }).build().also { it.setSessionExtras(Bundle().apply { putString(PracticeSession.GENERATION, generation) }) }
        publishRepeatButton()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = session?.player
        if (player == null || (!player.playWhenReady && practice?.isWaiting != true) || player.mediaItemCount == 0) stopSelf()
    }

    override fun onDestroy() {
        practice?.release()
        session?.run {
            player.release()
            release()
        }
        session = null
        super.onDestroy()
    }
}
