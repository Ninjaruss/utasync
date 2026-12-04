# ADR-0008: Practice a passage without timing the whole song

- Status: accepted scope and minimalist design by the owner, 2026-12-04; implemented locally
- Date: 2026-12-04

## Context

The owner wants favorite songs to become useful for karaoke memorization and Japanese study
with little preparation. Android already plays untimed words but only follows fully timed
songs. Automatic alignment has not passed its accuracy gates. Timing a whole sheet must not
be a prerequisite to repeating and studying a chorus.

## Decision

- A passage stores selected words' line range and independently chosen audio boundaries.
  Store one passage per song in Room v2, separate from lines and timing anchors.
- Untimed passages default to all selected words, with optional explicit manual Focus navigation. Complete, strictly ordered timings
  inside a passage can enable following there without marking the entire song synced.
- Never interpolate missing line starts or turn audio boundaries into lyric timestamps.
  Scoped tap-along writes only the selected user pins, atomically and with replacement warnings.
- PlaybackService owns ranges and cancellable repeat gaps; UI frames only display its state.
  Its CPU wake handling spans playback and intentional gaps, released on pause/interruption/error.
  Foreground display-awake behavior is separate and never forces the screen to unlock.
- Whole songs play once and stop, with explicit song repeat. Play after EOF restarts. Line/song
  repeat Off allows normal playback; passage Off remains bounded at B. System controls expose Repeat.
- Passage hide/reveal and contextual study/replay are optional owner-approved practice actions,
  without invented line/word timing or automatic drill progression.
- Use the approved minimalist player: three nearby lines, centered playback, and a named
  Lyrics sheet holding display and occasional timing tools. Keep native touch/accessibility sizes.
- Preserve published v0.1.0 data through an explicit 1→2 migration. Debug installs separately.

## Evidence and consequences

The owner approved the minimalist screenshots and explicitly requested implementation. Native
synthetic-audio, UI and migration checks are recorded in ledger L73. This is not certification
of alignment accuracy or a substitute for an owner trial on real songs. Setup still requires
choosing audio boundaries when timestamps are absent; this change reduces that task's scope.
ADR-0002 and the unresolved automatic-alignment decision in ADR-0007 are unchanged.

## Reversal

Revisit manual navigation if real use shows it prevents useful practice. Revisit one passage
per song if users need several saved sections. A future aligner must pass its own prior gate;
its arrival does not authorize overwriting user pins or conflating passage bounds with timings.
