# Utasync for Android

Native successor to the PWA (ADR-0002). Local audio only (ADR-0005). This is the
native player: library, audio import, `.lrc` import, background playback and a
lyric practice view. There is no automatic alignment yet; that engine is evaluated by the Phase 0
experiment (`../experiments/phase0/`, ADR-0003).

## Focus and passage practice

Swipe left over the lyrics for the next line, or right for the previous. Timed
navigation seeks without changing play/pause; manual lyrics change only the selected
words and keep the audio and passage repeat in place. The timed current line has an
immediate accent and background; a manual selection says **Selected for reading**.
Screen-reader actions offer **Previous lyric / Next lyric**, and tapping nearby lines
remains available. The swipe hint can be dismissed; **Lyrics → Lyric navigation help**
keeps the instructions available.

The footer has **Rewind 5 seconds / Forward 5 seconds**, a centered play button, and
named Practice and Speed controls. Seek buttons stay within an active passage's audio
boundaries. Lyrics, Repeat and word-study sheets keep **Done** above their scrolling
content. An empty saved-passage state explains how to choose and save a passage.

The player keeps three nearby lines in Focus. Open **Lyrics** to switch to **All lyrics**,
change furigana, inspect the displayed line's words, or open the timing tools. Tapping a word
pauses playback for lookup. The study sheet holds the full line, highlights the chosen word,
and lets you select another word without opening a new popup. **Replay line** uses known adjacent
line boundaries; an untimed selected passage offers **Replay passage** instead. Replays play once;
closing restores the prior practice selection paused. When lookup interrupted playing
audio, **Resume song** explicitly returns to playback with that practice selection,
including after a replay. Lookup opened while already paused offers no resume action.

**Lyrics → Practice a passage** selects a continuous group of lines. Continue to choose its
audio boundaries: listen/scrub and use **Set start here / Set end here**, or edit the timestamps
as `m:ss.mmm`. Preview before **Save and practice**. One saved passage is remembered per song;
reopening a song offers **Resume passage** without starting audio automatically.

**Practice** always opens the same panel: choose a line, whole song or passage,
resume a saved passage, and switch Repeat on/off there. The footer shows the target
and repeat state; Speed stays directly accessible. Passage **Hide lyrics / Reveal
lyrics** sits beside the lyric area, so recall practice does not add another footer row.
The Lyrics sheet holds display, word inspection and timing/file tools.

Repeat gaps remain optional (2/5 seconds), and a saved passage never starts audio
without an explicit playback action.

Active foreground practice keeps the display on; pausing or leaving the player releases it.
You can still lock the phone for audio-only practice. Repetition and repeat gaps run in the
playback service with CPU wake handling. The system media player exposes a Repeat action;
its placement depends on Android/device controls.

A song plays once and stops by default. **Song finished** indicates EOF; Play restarts from the
beginning. **Repeat whole song** is an explicit option. Active line/passage repeat continues at
its boundary, including the final line. Turning line/song repeat off continues normally to EOF;
turning passage repeat off plays to its selected end once.

Untimed passages show all selected words by default, with no claim that one is current. You
can choose Focus in Lyrics to move manually between neighboring lines; that per-song passage
choice is remembered separately. Moving through words does not seek audio or generate timing. **Time these lines** in passage controls lets you
tap just the selected lines later. A fully timed passage can follow while the rest of its song
remains untimed. Saving a passage never writes line timings or marks the entire song synced.

Passages are associated with their original lyric sheet and audio URI. If the sheet changes,
choose its words again; old line indices are never silently reused for different words.

## Modules

| Module | Kind | Holds |
| --- | --- | --- |
| `:app` | Android app | Compose UI: library, player |
| `:playback` | Android library | `PlaybackService` (Media3 session + ExoPlayer), `PlayerConnection` |
| `:data` | Android library | Room: songs, lines, anchors, alignment runs |
| `:prepare` | Android library | LRCLIB client and retry policy, audio tag reading, the lyric-sourcing ladder (`prepareSong`) |
| `:align` | **pure Kotlin/JVM** | LRC parsing and writing, sheet↔LRC matching, prior windows, anchors, line clock |
| `:japanese` | Android library | Tokenising, furigana, the ambiguity mark, sense selection, grammatical roles |

`:inference` (ADR-0002) is added when there is code for it.

### What `:japanese` brings in, and what each is used under

| Dependency | Licence | Obligation |
| --- | --- | --- |
| `com.atilika.kuromoji:kuromoji-ipadic` | Apache 2.0 (Kuromoji), IPADIC's own terms (the bundled dictionary, NAIST) | keep the notices |
| Vendored JMdict/EDICT, converted into the Room seed by `scripts/build-japanese-db.mjs` | CC BY-SA 4.0 (EDRDG) | **credit in the app**, not only in a file |

The in-app credit is `DICTIONARY_ATTRIBUTION` in `app/.../ui/ReadingSetting.kt`, shown under
**Credits on the Settings screen** (it moved there from the Lyrics screen when the app-wide
settings were split out). A test holds it to naming each work and its licence, so it cannot be
deleted quietly. Both dependencies were asked for and approved (CLAUDE.md rule 5), and both are
F-Droid-clean.

### What the readings do NOT claim

**No reading shown is claimed to be the one being sung.** A singer assigns readings freely, and
nothing in the app hears the audio — the alignment engine is undecided (ADR-0003). So the app
shows the *dictionary* reading, marks a word that is known to be read more than one way, and lists
the other readings when the word is tapped. The reading control's third state ("as sung, where it
is known") exists for the day an engine produces a transcript; today it shows what the dictionary
state shows, and the screen says so.

**How accurate that is has been measured, and the corpus behind it is unverified.** See ledger
L58: 99 words over 46 invented sentences, 89 right — but all 46 entries are `"kind": "unverified"`,
which means **nothing in that number has been checked by a Japanese speaker**. `canCertify` keeps
unverified entries out of the gate on purpose, so the certified count is 0 of 99 until the owner
reads the corpus.

### What the app does NOT claim about an LRC's fit

**Nothing in the app verifies that a lyric sheet belongs to the audio it is stored against.** Rung
1 (`/api/get`) sends the file's duration and LRCLIB's server applies its own ±2 s rule; a candidate
the user picks and an imported `.lrc` file get no such rule. A fit check was pre-registered,
measured and **failed its gate** (ledger L66, `experiments/fit/`): a record for a cut within 30 s
of the user's file is caught 13% of the time, and no trailing-gap or span-ratio threshold closes
that hole at a usable false-alarm rate.

What ships from that measurement is the one statement arithmetic can make, and it carries no
tolerance because it needs none:

- `pastEndLines` (`:align`) — a line cannot start after the file ends. The player shows a banner
  when any does, judged on the times the user actually sees (anchors applied). Of 105 real LRCLIB
  records, none trips it against its own length, so it cries wolf on none of them.
- `lengthComparison` (`:app`) — a candidate's length is shown as a difference from the user's file
  ("8 s longer than your file"). Nothing is hidden, reordered or marked unsuitable: no measured
  cut-off separates a usable record from an unusable one.

So the app states what it knows and leaves the verdict to the user pressing play. No wording in it
may say the fit was checked.

## Build

Requirements: JDK 17, Android SDK 35. Open this folder in Android Studio, or:

```sh
# Everything CI runs: every JVM unit test, then the debug APK.
./gradlew :align:test :data:testDebugUnitTest :playback:testDebugUnitTest :prepare:testDebugUnitTest :japanese:testDebugUnitTest :app:testDebugUnitTest :app:assembleDebug
```

For a release build — signing, the launcher icon, and the list of what still stands between this
and a store — see [RELEASING.md](RELEASING.md).

## What has been verified, and what has not

- Warnings are errors in all five modules (`allWarningsAsErrors = true` in each module's
  `build.gradle.kts`). The flag was checked once by planting a deliberate warning in `:prepare`
  and watching that build fail; the other four modules were not planted in, only observed to
  compile clean with the flag on.
  `:align` compiles with Kotlin 2.1.0 and its 43 tests pass. Its window planner
  produces exactly the windows of `experiments/phase0/knownTextAlign.mjs` on a real song
  (48 of 48, difference 0.0 s).
- `:app`, `:data` and `:playback` were written without an Android SDK, then compiled for the
  first time with the versions below (no source changes were needed). CI
  (`.github/workflows/android.yml`) runs every JVM unit test — `:align:test`,
  `:data:testDebugUnitTest`, `:playback:testDebugUnitTest`, `:prepare:testDebugUnitTest`,
  `:app:testDebugUnitTest` — and then
  `:app:assembleDebug`. The test tasks have to be named: `assembleDebug` does not compile unit-test
  sources, so a build that only assembles cannot catch a broken or deleted test.
- Versions in `gradle/libs.versions.toml` are deliberately conservative and known to work
  together. Upgrade them as a set (KSP must match Kotlin exactly).

## Phase 1 acceptance (from the technical assessment)

- Highlight within 30 ms of `player.currentPosition` across a full song (instrumented test).
- Playback continues in the background with notification controls.
- The manifest declares `INTERNET`, used during preparation only: a lyric lookup against LRCLIB
  carrying the title and artist and, where known, the duration, read from the user's own file
  (the fuzzy search sends no duration, and no album is sent by either endpoint: `TrackQuery` has
  no album field, and `LrclibQueryTest` keeps it that way). Lyric fetching
  defaults to on and can be switched off from the lyrics screen (`FetchSetting`). Code-level, not
  observed: the HTTP transport (`UrlConnectionHttp`) is constructed only in `UtasyncApplication`
  for the lookup, and `:playback` has no reference to lookup or HTTP, so nothing in the playback
  path reaches the network. No one has watched network traffic during playback; this rests on the
  call graph, not a measurement.
- Corrections are not trapped here: the player's overflow menu exports a plain `.lrc` carrying the
  resolved times (pins folded in over the computed ones), with no `[offset:]` or metadata tags.
  `writeLrc` is covered by JVM tests in `:align` (including a round trip through `parseLrc`);
  the exported file follows the resolver's monotonic view: where pins disagree about order, it
  contains the repaired order, which can differ from what is stored. The menu, the file picker and the file write in `PlayerScreen` have no automated test and have
  not been exercised on a device.

## Pins survive everything

> **Upgrading from v0.1.0:** Room's explicit 1→2 migration adds the passage table and preserves
> songs, lyrics, user pins, alignment runs and the dictionary. Do not uninstall the released app
> to upgrade: that discards its local library. Very early development builds changed the v1 schema
> before release; those unsupported development shapes differ from the published v0.1.0 baseline.

Debug builds use `net.ninjaruss.utasync.debug` and a `-dev` version suffix, so local development
and instrumentation can install beside the signed published app without replacing its library.
>
> The database is created from a prebuilt asset (`data/src/main/assets/utasync-seed.db`), which
> holds every table, so **any later entity change needs the asset rebuilt**: build `:data` (KSP
> re-exports the schema), then `node scripts/build-japanese-db.mjs`. `tests/scripts` fails if the
> asset and the exported schema disagree.

A timing the user sets (by nudging a line or tapping along) is stored as an anchor, apart from
the computed times in `lines`. Re-alignment, re-import or a pipeline change rewrites only the
computed times; it cannot touch an anchor. This is the product's one non-negotiable guarantee
(ADR-0002): the predecessor lost user corrections to re-runs.

`resolveStarts(lines, anchors)` in `:data` is the **only** way to read timings. Never read
`LineEntity.startMs` in a screen: it is just the latest computed time and silently ignores the
pins. Check with `grep -rn startMs android/app/src/main`; every hit must be a write at import or
unrelated to line times. Where pins disagree about order, the resolver returns a monotonic view
(earlier line wins) and changes nothing stored; re-nudging either line fixes it.

There is a second way to break the guarantee without writing an anchor: anchors are keyed by
`lineIndex`, so **replacing a pinned song's lyric sheet with a differently split one moves every
pin onto different words**. `prepareSong` therefore returns `RefusedHasPins` for a song with any
`source = "user"` anchor unless the user says to go ahead (`allowReplaceSheet`). "No anchor row
was written" is not enough on its own; both properties are asserted in `PreparationTest`.

Automatic timings may only be stored with `SongDao.upsertAuto` and user pins only with
`SongDao.upsertUser`; the raw `upsertAnchor` is `protected`, so no caller outside the DAO can
write an anchor of the wrong source past those two checks. A pin is removed with
`SongDao.deleteAnchor` (the nudge screen's "Clear pin"), the only supported undo.

**CI runs every JVM unit test. The instrumented tests still need a device or emulator.**
`PinsSurviveReAlignmentTest` (real Room: pin, re-align, resolve; auto write cannot replace a pin;
each door refuses the other's source; clearing a pin restores the computed time) and
`WaveformDecoderTest` do not run in CI; neither do `:data`'s `LineCountsTest` and `ClearAnchorsTest`.
Before merging anything that touches timings, run them:

```sh
./gradlew :data:connectedDebugAndroidTest :playback:connectedDebugAndroidTest
```

All of `:data`'s instrumented tests (`PinsSurviveReAlignmentTest`, `LineCountsTest`,
`ClearAnchorsTest`) were executed once on an API-35 emulator during the lyric-sourcing work: 10
tests, 0 failures (as reported by the person who ran them; not re-run when this README was
written). That is the first time the pin-guarantee tests had run on this branch. It still
does not prove the *app* preserves pins end to end: those tests exercise the DAO and resolver layer
against real Room, not the UI with a file-backed database. `WaveformDecoderTest` (`:playback`) was
not part of that run.
