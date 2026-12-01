package net.ninjaruss.utasync

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import net.ninjaruss.utasync.ui.LibraryScreen
import net.ninjaruss.utasync.ui.PlayerScreen
import net.ninjaruss.utasync.ui.SettingsScreen
import net.ninjaruss.utasync.ui.UtasyncTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val dao = (application as UtasyncApplication).database.songDao()
        setContent {
            UtasyncTheme {
                // Three screens; a navigation library is still not worth it.
                var openSongId by rememberSaveable { mutableStateOf<Long?>(null) }
                var settingsOpen by rememberSaveable { mutableStateOf(false) }
                val songId = openSongId
                when {
                    // Checked first so Back leaves settings for the library rather than the app.
                    settingsOpen && songId == null -> {
                        BackHandler { settingsOpen = false }
                        SettingsScreen(onDone = { settingsOpen = false })
                    }
                    songId == null -> LibraryScreen(
                        dao = dao,
                        onOpen = { openSongId = it },
                        onSettings = { settingsOpen = true },
                    )
                    else -> {
                        BackHandler { openSongId = null }
                        // The player hosts its own settings route, the way it hosts the lyrics
                        // and correction screens, so returning from it lands back on the song.
                        PlayerScreen(songId = songId, dao = dao, onBack = { openSongId = null })
                    }
                }
            }
        }
    }
}
