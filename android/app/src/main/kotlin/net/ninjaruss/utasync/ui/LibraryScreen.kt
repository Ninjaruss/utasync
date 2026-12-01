package net.ninjaruss.utasync.ui

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import net.ninjaruss.utasync.UtasyncApplication
import net.ninjaruss.utasync.data.SongDao
import net.ninjaruss.utasync.data.SongEntity
import net.ninjaruss.utasync.data.readinessOf
import net.ninjaruss.utasync.playback.PlayerConnection

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LibraryScreen(dao: SongDao, onOpen: (Long) -> Unit, onSettings: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val songs by dao.observeSongs().collectAsStateWithLifecycle(initialValue = emptyList())
    val counts by dao.observeLineCounts().collectAsStateWithLifecycle(initialValue = emptyList())
    val countsBySong = remember(counts) { counts.associateBy { it.songId } }
    val pickAudio = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            val id = importAudio(context, dao, uri)
            // Not awaited: the song is in the library now and its row follows the lookup via the
            // Flow. The outcome is discarded on purpose; prepareState and the lines say it all.
            (context.applicationContext as UtasyncApplication).lookUpLyrics(id)
            onOpen(id)
        }
    }

    // Which row's overflow menu is open, and the song the confirmation dialog is asking about
    // (null for neither). The dialog carries its own pin count, read when it opens, so the
    // warning can name hand-timed work that is about to go.
    var menuFor by remember { mutableStateOf<Long?>(null) }
    var confirming by remember { mutableStateOf<Pair<SongEntity, Int>?>(null) }

    // Built on the first deletion only, and never before: constructing a MediaController binds to
    // the playback service and so starts it, which the library screen has no other reason to do.
    // It exists because deleting the song that is playing must stop it — otherwise the audio keeps
    // going and its notification keeps naming a song that is no longer in the library.
    var connection by remember { mutableStateOf<PlayerConnection?>(null) }
    DisposableEffect(Unit) { onDispose { connection?.release() } }

    fun delete(song: SongEntity) {
        scope.launch {
            dao.deleteSong(song.id)
            // Read from the snapshot this row was drawn from, with the deleted song taken out:
            // whether anything still needs the file is a question about the other songs.
            val remaining = songs.filter { it.id != song.id }.map { it.audioUri }
            audioUriToRelease(song.audioUri, remaining)?.let { uri ->
                // Android refuses a release of a permission that is not held, which is a normal
                // outcome here (a song imported before the app took persistable permissions, or a
                // grant the system has already dropped). Nothing is wrong and there is nothing to
                // tell the user: the song is gone either way.
                runCatching {
                    context.contentResolver.releasePersistableUriPermission(
                        Uri.parse(uri),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION,
                    )
                }
            }
            val c = connection ?: PlayerConnection(context).also { connection = it }
            c.connect { player ->
                if (player.currentMediaItem?.mediaId == song.id.toString()) {
                    player.stop()
                    player.clearMediaItems()
                }
            }
        }
    }

    confirming?.let { (song, pins) ->
        AlertDialog(
            onDismissRequest = { confirming = null },
            title = { Text("Remove \"${song.title}\"?") },
            text = { Text(deleteSongMessage(pins)) },
            confirmButton = {
                TextButton(onClick = {
                    confirming = null
                    delete(song)
                }) { Text("Remove") }
            },
            dismissButton = {
                TextButton(onClick = { confirming = null }) { Text("Keep") }
            },
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Utasync") },
                // The app's settings hang off the library, because the library is where the app
                // starts. They used to live at the bottom of a per-song Lyrics screen, so with
                // an empty library -- a first run -- not one of them could be reached.
                actions = {
                    IconButton(onClick = onSettings) {
                        Icon(Icons.Filled.Settings, contentDescription = "Settings")
                    }
                },
            )
        },
        floatingActionButton = {
            FloatingActionButton(onClick = { pickAudio.launch(arrayOf("audio/*")) }) {
                Icon(Icons.Default.Add, contentDescription = "Add a song")
            }
        },
    ) { padding ->
        if (songs.isEmpty()) {
            Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
                Text("Add a song from your device to get started.", Modifier.padding(24.dp))
            }
        } else {
            LazyColumn(Modifier.fillMaxSize().padding(padding)) {
                items(songs, key = { it.id }) { song ->
                    val c = countsBySong[song.id]
                    val status = libraryStatus(readinessOf(song.prepareState, c?.total ?: 0, c?.timed ?: 0))
                    ListItem(
                        headlineContent = { Text(song.title) },
                        supportingContent = {
                            val text = status ?: song.artist.takeIf { it.isNotBlank() }
                            if (text != null) Text(text)
                        },
                        // A visible control rather than a long-press: a library with no way out of
                        // it is the defect, and a gesture nothing on screen mentions is barely a
                        // way out. Deleting is two deliberate taps and a named confirmation.
                        trailingContent = {
                            Box {
                                IconButton(onClick = { menuFor = song.id }) {
                                    Icon(Icons.Filled.MoreVert, contentDescription = "More for ${song.title}")
                                }
                                DropdownMenu(
                                    expanded = menuFor == song.id,
                                    onDismissRequest = { menuFor = null },
                                ) {
                                    DropdownMenuItem(
                                        text = { Text("Remove from library") },
                                        onClick = {
                                            menuFor = null
                                            scope.launch {
                                                val pins = dao.anchors(song.id).count { it.source == "user" }
                                                confirming = song to pins
                                            }
                                        },
                                    )
                                }
                            }
                        },
                        modifier = Modifier.clickable { onOpen(song.id) },
                    )
                }
            }
        }
    }
}
