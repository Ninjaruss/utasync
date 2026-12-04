# Focus view and passage practice

Date: 2026-12-04
Status: minimalist design and approved practice/background follow-up implemented locally; API35 checks passed.

## 1. Scope and decision provenance

Owner-selected: a three-line Focus view, a visible Focus / All lyrics switch, a labeled
Lyrics bottom sheet instead of overflow, and persistent playback controls. The owner then
confirmed that this change covers Focus plus saving/repeating a passage, including untimed
lyrics. This document resolves the remaining behavior as recommendations for that scope.

The owner subsequently requested a more minimalist overall design, approved the revised screenshots
("Looks good"), and said "Proceed". Section 3 is that adopted direction: the view switch lives
in the Lyrics sheet. Implementation is authorized. This approval is not a real-song usability trial.

Proposed here, not separately owner-adopted: one remembered passage per song initially;
manual paging for untimed passages; optional repeat gaps; the storage and service design.
Do not describe these details as separately approved decisions.

Owner subsequently approved the design-review follow-up: foreground screen-awake practice,
direct Repeat toggling, contextual line study/replay, all selected words by default for untimed
passages, and optional hide/reveal. They additionally requested screen-off repeat and clear
end-of-song behavior. The explicit implementation request authorizes these reversible changes.

Not included: automatic alignment, guessed/interpolated timings,
reading overrides, new grammar explanations, accounts, new dependencies, or PWA features.
ADR-0002 remains in force. ADR-0007 remains proposed; this work does not decide it.

## 2. Product promise

Bring in a favorite song, choose the part you want to learn, and start practicing without
first timing the whole song. Reading and understanding its Japanese remain part of that
same player. Passage boundaries select audio; they do not certify lyric alignment.

Vocabulary:

- Passage: a contiguous selection of lyric lines associated by the user with an audio range.
- Audio range: start-inclusive, end-exclusive positions in the original recording.
- Line timing: a known start for an individual lyric line, read through `resolveStarts`.
- Follow: automatically choose the current lyric line from known line timings.
- Manual follow: the user chooses the displayed line; playback never claims it is current.

## 3. Player layout

```text
Back    Song title                         Lyrics

        Untimed lyrics (only when applicable)

              previous lyric
              CURRENT LYRIC
              next lyric

              Passage · lines 10–15
---------------- seek bar --------------------
1:02                                      3:41
Repeat on            Play/Pause            Speed
```

Use a single flat player surface, no persistent segmented control or filled bottom band, and
no outlined chips. Play/Pause is centered and the only filled control. Preserve native Material
tap targets, focus/pressed states and light/dark dynamic colors; fewer outlines is not smaller
hit areas. The screenshots use the fallback palette, not a new mandatory fixed color scheme.

The passage label appears only while practicing a passage and is itself a button opening the
repeat sheet, where Change and Stop practice live. The footer Repeat button directly toggles
the current passage/line/song target and indicates On/Off. With no target, a fully timed current
line becomes the target; otherwise Repeat opens the chooser. A line/song label opens its options.
The repeat sheet always offers Choose passage, so the new feature is reachable at the moment
someone wants repetition, as well as through Lyrics. No separate loop-icon vocabulary.

Top title stays a single ellipsized/marquee line. Lyrics opens a Material modal bottom sheet:

- View: Focus / All lyrics switch, followed by furigana using existing labels and caveats.
- Practice: Practice a passage; Words in this line.
- Lyrics and timing: a disclosure containing Find or replace lyrics; Tap along; Fix timing;
  Export .lrc. These occasional setup tasks need not all be shown on first opening.
- Settings link, below the song-specific actions.

Selecting an action dismisses the sheet before opening another surface. No stacked sheets.
Fix timing uses All lyrics in its dedicated task; returning restores the previous view.
Furigana takes effect immediately. Focus/All lyrics is one persisted app preference for normal playback; default
new installs to Focus, preserving a stored choice. Existing installs with no preference start
in All lyrics to preserve their current behavior. Untimed passages initially show all selected
words without pretending that one is current. An explicit passage view choice is remembered per
song, separately from the normal-player preference. No three-dot menu remains on the player.

## 4. Focus behavior

Three logical lyric lines, not three rendered rows. The current line is larger and primary;
neighbors are smaller but readable, without fading below accessible contrast. Japanese is
left aligned. The owner requested a larger singing view: default to 36-sp focused text and
20-sp neighboring cues, honoring Android's font scaling. Keep those role sizes stable rather
than shrinking each long line independently. Full-sheet/correction typography is unchanged.
Keep the lines in a compact centered group with natural row heights and ruby space;
do not distribute them into screen-height thirds. Wrap complete lines rather than
truncate, shrink, or horizontally scroll them. Font scale, narrow screens, landscape and
long lines may require vertical scrolling. The current words take priority over exact centering.

Before the first timed line, show the first line as upcoming, without active styling. Do not
invent a countdown or instrumental detection. With starts alone, the last line can remain
current through silence; this design makes no new claim about vocal ends. Show no active line
after playback ends. At either end of the sheet omit the missing neighbor rather than reserving
an empty row. This replaces the original equal-height slots after the owner's dead-space feedback.
For a one-line passage, show that line alone; Focus never leaks unselected lyrics into a passage.

Focus is available with untimed lyrics too. Show Untimed lyrics beneath the song title; the
selected line uses neutral emphasis, not the timed line's primary-color state. The previous
and next lyric rows become buttons with small directional chevrons and accessible names
Previous line / Next line. They navigate words, not audio. Hide the absent neighbor's action
at selection edges. Explain this gesture on first use; no extra permanent navigation row and
no swipe-only gesture. Keep word lookup on the selected line distinct from these row actions.
There is no timed auto-scroll. Changing view or opening/closing a sheet preserves this cursor.
A repeat does not move the manual cursor behind the user's back. The user can return to the
first selected line through a First line action in the repeat sheet.

All lyrics shows the entire sheet in normal playback, or the selected passage during practice;
Show whole song exits passage practice without deleting the saved passage. In manual follow,
tapping a row selects its words and does not seek. In timed follow, tapping a neighboring row
seeks to its resolved start, as today. Word taps remain distinct from row taps. Long press still
opens nudge only where a line timing exists; untimed lines offer Time these lines instead.

## 5. Choose and save a passage

One reusable editor, opened by Practice a passage, Choose passage, or Change. It pauses normal
playback and suspends the active loop. Opening it never deletes or overwrites a saved passage.

1. Choose words. Show the sheet with line numbers and plain line selection targets. Tap a first
   line, then a last line to select a contiguous range (reverse order is normalized). A single
   line is valid. Selection does not seek or open dictionary entries. Explicit Start line and
   End line controls let either edge be changed without restarting. Continue opens audio setup.
2. Choose audio. Show the selected words, normal play/pause and seek, and Start here / End here.
   These buttons read the player's clock even when paused. Set either edge in either order.
   Each boundary has an accessible numeric minutes/seconds/milliseconds field for adjustment;
   no waveform implementation or arbitrary nudge step is needed for this release.
3. Preview. Preview passage starts at A, stops at B, and returns paused to A. It never saves.
   Explain once: Choose the audio that contains these words. It need not start at the first word.
4. Save and practice. Save the line range and A/B together, enter passage practice at A paused,
   with Repeat passage On. The user presses Play. After commit, show a short Saved notice with
   Undo when replacing an earlier passage. Undo restores that earlier record and stops the new loop.

Where resolved timings exist, prefill A from the first selected line and B from the immediately
following line only if it is timed, otherwise from a known final file duration when selecting
the last sheet line. Do not skip untimed lines to borrow a distant endpoint. Unknown endpoints
stay unset. Prefills are editable audio boundaries, never new user pins.

For an entirely untimed sheet, both endpoints start unset; the existing playhead is preserved
so the user can listen or scrub to the part they want. Show Start not set / End not set.
Save/preview requires known duration and 0 <= A < B <= duration. Unknown duration, lost file
permission or player load failure gives a specific recovery action, not a fake zero-length range.
Do not impose a minimum passage length beyond the player's representable time unit.

Back from audio setup returns to word selection without discarding the draft. Leaving the editor
with a changed draft offers Keep editing / Discard changes. Cancel returns to the prior player
position, view and passage, paused. No audio resumes unexpectedly.

## 6. Practice and repetition

The saved passage is visible when its song opens, with Resume passage; it is not auto-activated.
One saved passage per song initially avoids a new naming/library system. Replacing it is reversible
with Undo; Forget saved passage removes only that record, never words, audio, or line timings.

Active practice clamps user seeking to [A, B]; seeking to B leaves playback paused there. Pressing
Play at B starts at A. Repeat Off plays to B and pauses; Repeat On returns to A and repeats.
Stop practice cancels repetition, restores the normal whole-song seek range, and retains the
current position and play/pause intent. Choosing another song stops this practice session.

Repeat sheet: On/Off, gap of None / 2 seconds / 5 seconds, Change passage, First line when manual,
and Stop practice. Default gap None. Gap presets are UI choices, not measured learning optima;
record them as such in the ledger before implementation, per CLAUDE.md. Gap is wall-clock time,
independent of playback speed. During it the audio is paused and the control says Skip gap.
Pause, a user seek, audio-focus loss, headset removal or leaving practice cancels the pending
resume. Explicit Play can restart; a delayed callback must never override a subsequent pause.

Passage repeat is owned by PlaybackService and continues with the screen off. UI frame callbacks
must not own loop completion or delayed resume. Normal background/notification pause works during
both audio and gaps. Suspend repetition in editors; returning restores configuration, paused.

## 7. Japanese study and partial timings

Word lookup works on the displayed manual line as well as on a timed current line. Opening a word
or Words in this line pauses playback, cancels a pending gap and freezes the inspected line.
Closing does not resume automatically. Preserve existing readings, alternatives, meanings and
word-role disclosures; do not add inline grammar or translations. This pause-on-inspection
behavior is proposed here and must be checked for friction during singing.

Follow is allowed for a selected passage when every selected line has a resolved start within
[A, B), starts are strictly increasing, and none of those pins required conflict repair. The
rest of the song may remain untimed. If any condition fails, use Manual follow for the whole
passage, with an optional Time these lines action. No proportional spacing, inference from
character count, or highlight stretching over missing lines. If timings change while practicing,
re-evaluate eligibility and switch visibly to manual rather than silently claiming follow.

Time these lines is a scoped version of Tap along, not a prerequisite to practice. Start with
the first selected line and map taps to its actual sheet index. Seek to A, pause, then let the
user start and tap once per line; B stops capture. Undo last tap and Save partial remain available.
Preview which existing user pins would be replaced and retain the current explicit replacement
confirmation. Commit selected taps atomically with upsertUser; do not alter untapped pins or
computed times. Saving taps does not change A/B and does not resume playback automatically.
Before commit preview the resolved result; reject invalid times and surface any conflict with
existing pins rather than quietly presenting a repaired timestamp as the exact tap.

Whole-song readiness keeps its current meaning: fully timed or not. Add a separate passage
capability calculation; a saved audio range does not increase timed-line counts or mark the
whole song synced. Do not enable whole-song auto-follow by feeding a partial list into LineClock.
Export .lrc retains its current timing-only meaning; passage A/B and selected words are not
fabricated line timestamps. Passage practice has no new audio export in this change.

## 8. Data, lifecycle and safety

Proposed Room v2 table practice_passages: songId primary/foreign key with cascade deletion,
firstLineIndex, lastLineIndex, startMs, endMs, lyricsFingerprint, audioUriSnapshot. One row per
song. Fingerprint the full ordered sheet text and line indices with unambiguous serialization;
exclude computed times, pins and dictionary enrichment. Snapshot the current audio URI.
No lyric text in diagnostic output. Keep gap preference separately from permanent line timing.

The editor draft and manual cursor survive rotation, but only Save writes the passage. A saved
passage survives app restarts; an active loop and its delayed resume do not restart after process
death. Reconnect a rotated UI to service state rather than issuing a fresh Play command.

A text/line-structure replacement makes the word association stale. Pause active practice and
show Lyrics changed — choose the words for this passage again. Retain A/B for deliberate reuse;
do not silently bind old line indices to new words, and do not erase pins through a new path.
A timing-only update leaves the association valid and rechecks follow eligibility. An audio URI
change invalidates the audio association and asks for new boundaries. Recheck known duration on
load; a range beyond it must be edited, not silently clamped and saved. An in-place file change
at the same URI/length cannot be detected by this snapshot; this is not an audio identity claim.

Ship an explicit Room 1->2 migration that only adds the new table, preserving the existing songs,
lines, pins, runs and dictionary. Rebuild the new-install seed from the exported v2 schema. Verify
both a real v0.1.0-shaped database upgrade and a clean seeded install; no destructive fallback.

## 9. Implementation sequence and release checks

The repository requires a spike before new application code (CLAUDE.md rule 3). The pre-registered
gate is in experiments/passage-practice/README.md. The owner's subsequent explicit implementation
request authorizes building the approved design before their private real-song trial; that trial
remains an unverified release check, not a gate falsely recorded as passed. Service feasibility
is being verified with native synthetic-audio instrumentation, independently of the HTML sketch.

After that gate passes, implement in small coherent changes:

1. Focus/manual-follow presentation and Lyrics sheet, preserving existing playback and lookup.
2. Pure passage validation, Room migration/DAO and seed update, without claiming user-facing release.
3. Service-owned passage range/repeat/gap commands and clock state, tested without UI frame ticks.
4. Selection/boundary editor, preview, undo and saved-passage resume; wire it into the player.
5. Scoped tap-along and passage-only follow, preserving pin protections and whole-song readiness.
6. Verify the complete flows on device; update release notes only for observed behavior.

Required checks: timed and untimed songs; single-line and multiline passages; start/end of file;
invalid/missing endpoints; partial/conflicting/equal/out-of-range line starts; no words/no audio;
word inspection during playback and a gap; repeat Off; seeks to/outside boundaries; pause and
audio interruptions during a gap; screen-off looping; rotation/process death; changing songs;
sheet replacement; timing-only updates; pin-preserving partial saves; seed and migration fidelity.
Synthetic original lyrics suffice for automated cases. Use privately held songs for listening.
Check small screens, large fonts, ruby wrapping, TalkBack, dark/light themes and Android 16.
Do not promise sample-exact looping; measure audible boundary behavior before choosing a tolerance.

## 10. Checkpoint / handoff

Inputs: branch codex/focus-passage-practice, native Android implementation and this chat's existing
uncommitted work. JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home.
Chosen: minimalist Focus/Lyrics layout, passage practice, and the owner-approved section 11 follow-up.
Completed: Room v2 storage/migration/seed, service-owned practice, editor/scoped timing, and the
practice/background follow-up. The development package suffix .debug preserves the released app.
Checks: earlier scope is recorded in L73–75. Current scope has passed five distinct native UI
flows on API35 (four in /tmp/utasync-practice-app-final.log, untimed recall rerun passing in
/tmp/utasync-passage-recall-check.log). The actual system notification Repeat action, final-line
screen-off looping, stop/replay at EOF, explicit song repeat, study replay/restore, hide/reveal,
manual navigation, pin preservation and large-text/dark/landscape rendering were observed.
Final playback regression: 15 passed in /tmp/utasync-repeat-ended-check.log; 157 affected JVM
unit tests passed. The rebuilt APK passed its last native EOF/system-controls check
(/tmp/utasync-native-eof-final-check.log), including verified display-off state. A sampled buffering
frame in an old assertion was replaced by checking resumed audio; Android active wake locks
are checked separately from the diagnostic history. Notification lookup uses one native query,
avoiding a slow refresh of every remote System UI node. App errors are never dismissed.
Unverified: physical-phone deep sleep/battery policies, owner real-song usability/listening,
TalkBack session and Android16. No release has been published. L76 records final evidence. The development APK is android/app/build/outputs/apk/debug/app-debug.apk;
no GitHub release was published. The read-only test emulator is closed after verification.
Publication phase (owner explicitly requested Publish to GitHub): versionCode 2 / versionName
0.2.0 and android/release-notes/v0.2.0.md are prepared. Signed release APK/AAB built successfully
(/tmp/utasync-v020-release-build.log); apksigner and jarsigner verified them. APK package remains
net.ninjaruss.utasync and its certificate matches downloaded published v0.1.0. Verification record:
/tmp/utasync-v020-release-verification.json. PR body prepared at /tmp/utasync-v020-pr.md.
Git commit failed because 1Password's SSH commit signer timed out (failed to fill whole buffer).
All 42 scoped files remain staged; the remote feature branch was created at unchanged cb99f1f,
so none of this implementation has been pushed and no release is published. An async user
question requests signing authorization. Preserve configured signing; do not bypass it.
Next: when the user is ready, retry signed commit and push; create the PR, run normal CI and
the existing Android release workflow on the branch as a dry run, merge after checks, tag
v0.2.0, wait for the signed draft assets, verify certificate/package/version and publish that
prerelease with the prepared notes. Publication is already authorized; do not ask again.
Physical-phone and private real-song review remain separate unverified checks.
Screenshots for selected-word study, all selected words, hidden lyrics, song end and the system
Repeat control have been inspected in the chat visualization folder as native-*.png.

## 11. Approved practice and background follow-up

Foreground playback and repeat gaps keep the display awake only while the player is resumed;
pausing, leaving the player or backgrounding releases that request. The power button still locks
the phone. Media3 local wake mode handles playback, and a service-owned partial CPU lock spans
active repeat and intentional gaps; pause, error, interruption and service release end it.
No screen wake or lock-screen display is forced.

The media session exposes a Repeat action. For a current passage it toggles passage repeat;
for a selected line/song it toggles that target. With no target, fully timed songs use the current
line, otherwise the song. Only resolved start/key arrays cross the session, never lyric text.
Notification/lock-screen placement is controlled by Android and may vary by device.

Whole songs play once and stop by default, showing Song finished. Play after EOF restarts at 0.
Repeat whole song is explicit. An active line or passage loop continues at EOF, including its
gap. Turning line/song repeat off permits ordinary playback to EOF; turning passage repeat off
plays only to B once. No automatic next track, random song or forced drill is introduced.

Hide lyrics is optional during passage practice, removes words from both rendering and the
accessibility tree, and offers immediate Reveal lyrics. Playback/Repeat remain available.
Hiding does not persist into another passage or a later practice session.

Word study holds the captured full line and highlights the selected word. Tapping another word
updates the same sheet; All words shows ordered dictionary meanings. Existing role/alternate
reading caveats remain. Replay line is available only with known adjacent endpoints (or EOF
for the last line); otherwise a selected passage offers Replay passage. This is bounded one-shot
audio, with no fabricated word timing. Closing restores the prior practice config paused, only
within the same service generation; a changed lyric text closes the sheet.

Implementation references: [Media3 local wake mode](https://developer.android.com/reference/androidx/media3/exoplayer/ExoPlayer.Builder#setWakeMode(int))
and [ExoPlayer wake-lock permission](https://developer.android.com/reference/androidx/media3/exoplayer/ExoPlayer).
These document the mechanism; they do not establish physical-device sleep behavior.
