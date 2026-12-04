# Passage practice — pre-registered design spike

Date: 2026-12-04. Status: native feasibility checks passed; owner real-song trial NOT RUN.
Time box: one working day.

Question: can a user start useful practice on one part of a song without timing the whole sheet,
and without mistaking manually displayed words for automatically aligned lyrics?

Design: ../../docs/superpowers/specs/2026-12-04-focus-and-passage-practice.md.
The local inline mockup is a design aid, not evidence of Android feasibility or a passed gate.

## Gate, written before execution

Use original synthetic lines in the throwaway interaction prototype, plus one timed song and
one wholly untimed song privately chosen by the owner. Keep their lyrics/audio out of git.

The interaction gate passes only if the owner can, without step-by-step agent instructions:

1. Select a chorus-sized passage, mark and preview its audio boundaries, save it and repeat it
   on the untimed song without timing any individual line.
2. Explain correctly that manual Next line moves the words, not the audio, and that saving A/B
   did not align the lyrics. If that distinction is confusing, revise the interface and rerun.
3. Practice a passage in the timed song, open a word meaning, resume deliberately and return to
   the full song without losing the saved passage or existing user timings.
4. Say whether boundary setup/manual navigation is acceptable for actual use. A usable button
   sequence alone is insufficient if the owner would still abandon preparing a favorite song.

Separately spike service-owned range repeat with existing Media3 APIs and synthetic audio on
an emulator/device. Verify range end, repeat Off, screen-off repetition, and pause/headset/focus
interruption during a pending gap; none may cause an unsolicited restart. No new dependency.
Record observed boundary overshoot rather than inventing an acceptable threshold afterwards.
If its adequacy cannot be judged in the time box, report the result as incomplete, not passed.

Pass requires both interaction acceptance and the service feasibility check. Failure means record
what failed and revise/simplify; do not start production work or substitute automatic alignment.

## Result recorded 2026-12-04

The owner approved the revised minimalist screenshots and explicitly said Proceed. That
authorizes implementation before their private real-song trial; it does not retroactively pass
the originally registered interaction gate. That part remains INCOMPLETE.

Native technical feasibility: PASS on an API-35 arm64 emulator. PracticePlaybackTest ran six
cases covering repeat, range-end stop, pause/seek during gaps, protected headset-removal broadcast
and competing audio focus. Latest three-cycle boundary overshoot was 8/4/4 ms with a 20-ms service
scheduling cadence. This is reported player position, not a listening test or universal bound.

PassagePracticeFlowTest exercised the real Compose → controller → service/Room path: untimed
passage setup/preview/save, screen-off repetition, manual navigation without seeking, word-sheet
pause, full-song return, scoped tap saving with an outside pin preserved, and automatic follow
inside an otherwise untimed song. Layout checks exercised rotation, dark mode and enlarged text.
The migration suite separately preserved the published v1 database's songs, lines, pins,
dictionary and runs, and opened the new seeded database. See ledger L73 and ADR-0008.

Original synthetic lyrics/audio only. No real-song listening, owner usability measurement,
TalkBack session or Android-16 device check has been claimed. The initial snapshot/boot System UI
ANR was an emulator issue; tests dismiss only that identified system dialog, never an app ANR.
