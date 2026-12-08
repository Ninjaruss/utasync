# Android lyric-control port — 2026-12-08

Owner requested the approved web-player improvements in the APK. Preserve Android's
accepted Focus/passage design (ADR-0008); implement the equivalent interactions rather
than introducing a second set of loop controls. No new dependency, model or database schema.

## Gate written before implementation

One-day trial. First run the dependency-free gesture/navigation contract model below.
Enter Android source only if its core cases pass. Release acceptance additionally needs
JVM checks, real Compose -> playback-service instrumentation, and a signed APK upgrade.

- Left swipe moves to the next nonblank lyric; right moves to the previous. No wrapping.
  Timed navigation seeks without changing play/pause. Manual Focus/untimed passage
  navigation changes only selected words, preserving audio position and practice ranges.
- Vertical scroll, diagonals, long press, multiple touches, cancellation, screen edges
  and word taps retain their own meaning. Swiping is disabled during timing correction.
  Accessible previous/next actions provide an alternative to touch gestures.
- The timed current row has an immediate accent/background and accessible current state.
  Manual selection is labelled separately and never claims to be the playing line.
- A dismissible, persisted swipe hint has permanent help under Lyrics. Native Speed
  remains a direct shortcut; repeat, saved-passage empty guidance and fixed sheet exits
  stay reachable. Add clearly labelled five-second seek buttons without shrinking hits.
- Word study captures whether playback was running, keeps its chosen line, and offers
  Resume song only when it interrupted playback. Done/Back/outside stay paused. Explicit
  resume preserves the prior practice range, including after a one-shot line replay.
  Song/text changes invalidate the study session.
- LRC repeated tags already work on Android. Fix global offsets appearing after lyric
  rows; preserve existing resolved timings and user pins. No acoustic-accuracy claim.

The gesture model uses the approved web guard's initial 56-distance/1.5-ratio/700-ms
choices expressed in native dp, with a 24-dp edge margin. Native touch-slop arbitration
and event consumption replace web click-suppression timers. These are interaction
choices, not thresholds calibrated on physical phones.

## Core gate result

`python3 experiments/ux/android_control_contract.py`: PASS, 10 original synthetic
gesture/navigation cases. This establishes only the proposed core decisions; native
event arbitration, accessibility and playback behavior still require instrumentation.

## Release acceptance

Passed locally on 2026-12-08:

- 425 JVM tests in the exact six CI tasks passed; release APK/AAB and release-vital
  lint built successfully. Counted task-specific reports, excluding old release-test
  reports, so cached variants cannot inflate the total.
- All nine app-flow cases passed across focused API 35 runs: the five original
  Focus/passage/screen-off/large-type regressions, and four new control flows covering
  timed and manual swipes, five-second seeking, accessible previous/next, explicit
  study resume/replay/text invalidation, hint persistence and fixed exits at 2x type.
- Typed finger gestures moved about 181 dp horizontally in 206/213 ms in the
  diagnostic run. Both directions reached their intended lyric. Vertical movement
  did not step. Actual paused/playing state and service-owned passage ranges were
  checked, rather than inferring them from a screenshot.
- The first input harness used generic pointer metadata, which the touch-only
  recognizer correctly rejected. It now injects actual finger metadata asynchronously.
  Other corrected test assumptions: wait for sheet dismissal before starting audio;
  cache screen bounds before Play; inspect selected-row word geometry rather than
  assuming Compose's virtual accessibility parentage. No product guard was loosened.
- Timed cue, manual cue, dark mode and 2x-type help screenshots were inspected. The
  current row has an immediate border/background/accent; Done stays above the long
  scrolling help. Temporary pointer diagnostics were removed from release source.
- The signed APK reports versionCode 3 / versionName 0.3.0 and the same certificate
  as the published v0.2.0 APK. An in-place v0.2.0 -> v0.3.0 emulator upgrade retained
  exact hashes of songs, lyric lines, user pins and saved passages, including an
  original synthetic pinned passage. Schema remains v2; no release-launch crash.

Reproduce with the README's six JVM tasks and `:app:connectedDebugAndroidTest
-Pandroid.testInstrumentationRunnerArguments.class=net.ninjaruss.utasync.PassagePracticeFlowTest`
on the dedicated emulator. The signed upgrade evidence and intermediate logs remain
in ignored `.cache/android-ux/`; no personal media or lyric text is published.

Publication remains a separate GitHub workflow check. Physical-phone OS gestures,
TalkBack use, Android 16 layout and real-song listening/accuracy are not certified.
