# Player transition trial — 2026-12-08

Owner approved the proposed web-player iteration in chat: direct mobile shortcuts,
quieter guidance, and a pause/explicit-resume word-study flow. This narrow trial
extends the owner's current web review; ADR-0002's general maintenance direction
and Android implementation are otherwise unchanged. No dependency or model added.

## Gate, written before implementation

- Loop, Speed and Saved keep one controls sheet. Each opens its named section,
  brings its target into view and places focus there; dismissal restores the shortcut.
- Swipe guidance can be dismissed and stays dismissed after reload. Guidance remains
  available in controls help. Manual selection is explained once on the selected row.
- Looking up a word pauses a playing song without seeking or changing loop points.
  The chosen line stays in view. Close/Escape/outside dismissal never auto-resumes.
  Resume song closes the lookup and resumes only by explicit action.
- Lookup from an already paused song stays paused on close. A new song or changed
  lyric text cannot retain the previous song's study popup/resume action.
- Existing gestures, row seeking, modal keyboard handling and manual selection regressions pass.

Use synthetic unit fixtures plus actual-player browser interaction at phone and desktop
sizes. Include a real song context if existing local review audio is available. A browser
pass establishes the implemented contracts, not human preference or physical-touch usability.

## Result

Implemented as the approved local trial. All contract checks passed:

- 257 affected tests across 42 suites passed, including direct shortcut focus and
  opener restoration, persisted hint dismissal, study pause/resume/dismissal,
  paused-song behavior, stale-content removal, and manual untimed study.
- TypeScript and scoped ESLint passed (zero errors; five existing hook warnings).
  The production bundle/PWA build passed with publicDir disabled because the
  preexisting broken benchmark-audio symlink blocks normal public-asset copying.
- Live phone checks at 390x844 and 375x667: all shortcuts focused their requested
  sections; the close header stayed visible; Saved explained its empty state;
  hint dismissal survived reload and help remained reachable. The focused lyric
  stayed above the measured dictionary panel (held-row bottom 305 px, panel top
  396 px in the small-phone check).
- Actual-player synthetic-audio checks: playing lookup paused, close stayed paused,
  already-paused lookup offered no automatic resumption, explicit Resume song
  closed the lookup and played. Manual untimed selection retained its own label.
- Desktop fresh-load lookup and dictionary bounds were inspected. A local real-song
  review fixture exercised loop -> word lookup -> explicit resume: loop points
  stayed set and playback resumed. No lyric text is recorded here.

The first phone trial found two related defects and they were corrected: the
mobile Saved empty-state explanation had been hidden, and the fixed dictionary
card could overlap the held line. The card now reports its actual bounds so the
lyric scroller reserves that space. Long entries can scroll within the viewport.
The shortcut's old test expectation of initially focusing the dismissal grabber
was intentionally replaced by the approved requested-section focus contract;
the hidden-backdrop guard and focus-return assertions remain.

Publication preflight on 2026-12-08 also passed from a clean release snapshot:
2,511 tests across 293 suites (five tests/two suites skipped), TypeScript,
repository lint (zero errors/five existing warnings), the corpus guard, 124
benchmark-tooling checks (one skipped), and the full public-asset production/PWA
build. The clean snapshot excludes ignored private audio and local test harnesses,
so the broken local benchmark symlink does not affect the release build.

No owner preference trial, physical-phone touch trial, or listening/lyric-accuracy
certification was performed. No alignment engine or song timing was changed.
This is ready for the owner's one-chorus trial; publication is verified separately.
