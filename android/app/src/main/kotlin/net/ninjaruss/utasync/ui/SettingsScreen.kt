package net.ninjaruss.utasync.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import net.ninjaruss.utasync.japanese.ReadingMode
import net.ninjaruss.utasync.prepare.FetchSetting

/** The caption under the automatic-lookup switch, named so a test can hold what it promises. */
internal const val AUTO_LOOKUP_CAPTION =
    "With this off, nothing is looked up when you add a song. Searching from a song's Lyrics " +
        "screen, pasting the words and importing an .lrc all still work."

/**
 * Everything that is a preference rather than a step: whether lyrics are looked up automatically,
 * which reading goes over the Japanese, and the credit the dictionary licences require.
 *
 * **This screen exists because none of it was reachable.** All three lived at the bottom of a
 * per-song Lyrics screen, below the paste box and the .lrc importer, so changing an app-wide
 * setting meant opening a song first — and with an empty library there is no song to open, which
 * made the automatic-lookup switch unreachable at exactly the moment a new user would want it.
 *
 * It is reached from the library, where the app starts, and from the player's overflow, so the
 * furigana control is still one tap from the lyrics it changes.
 *
 * Both settings are written the instant they change, like the controls they replace. There is no
 * save button, because there is nothing here that is only half-true until confirmed.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(onDone: () -> Unit) {
    val context = LocalContext.current
    val fetchSetting = remember { FetchSetting(context) }
    var autoLookup by remember { mutableStateOf(fetchSetting.enabled) }
    val readingSetting = remember { ReadingSetting(context) }
    var readingMode by remember { mutableStateOf(readingSetting.mode) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Settings") },
                navigationIcon = {
                    IconButton(onClick = onDone) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        Column(
            Modifier.padding(padding).padding(16.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("Look up lyrics automatically", Modifier.weight(1f))
                Switch(
                    checked = autoLookup,
                    onCheckedChange = { autoLookup = it; fetchSetting.enabled = it },
                )
            }
            // Says what the switch does NOT turn off, because "automatic" reads as "the only
            // way" and someone who turns it off should not believe they have lost search.
            Text(AUTO_LOOKUP_CAPTION, style = MaterialTheme.typography.bodySmall)
            HorizontalDivider()

            // One control, three states (spec 7 item 9) -- not a switch for furigana and another
            // for which reading.
            Text("Furigana", style = MaterialTheme.typography.titleMedium)
            Column(Modifier.fillMaxWidth().selectableGroup()) {
                ReadingMode.entries.forEach { mode ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .selectable(
                                selected = readingMode == mode,
                                role = Role.RadioButton,
                                // The whole row, so the label is the target and not just the dot.
                                onClick = { readingMode = mode; readingSetting.mode = mode },
                            ),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        // onClick = null: the row above owns the click, and the button must not
                        // announce itself as a second target to a screen reader.
                        RadioButton(selected = readingMode == mode, onClick = null)
                        Text(readingModeLabel(mode), Modifier.padding(start = 8.dp))
                    }
                }
            }
            // Always shown, not only under the sung state: someone has to be able to read what
            // that state does BEFORE choosing it.
            Text(SUNG_READING_CAVEAT, style = MaterialTheme.typography.bodySmall)
            HorizontalDivider()

            // In the app, not only in a file: CC BY-SA requires it (spec section 5). It moved
            // here with the setting it sat under; android/RELEASING.md records where it lives.
            Text("Credits", style = MaterialTheme.typography.titleMedium)
            DICTIONARY_ATTRIBUTION.forEach {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
