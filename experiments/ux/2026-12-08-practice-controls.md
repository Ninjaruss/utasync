# Android practice controls — selected 2026-12-08

Owner delegated the tradeoff after reviewing two alternatives. Select one consistent
Practice panel, with repeat inside it. Preserve direct playback and Speed. Move
Hide/Reveal to the lyric area and remove duplicate passage creation from Lyrics.

Pre-implementation gate: in idle, timed-line, song-repeat, passage and saved-passage
states, Practice always opens the same existing panel. It never toggles or seeks.
The panel retains all repeat targets and saved-passage actions. No new dependencies,
thresholds, schema or timing changes. Confirm core routing before source edits;
verify actual native UI and existing playback/passage assertions before completion.

Result: PASS. All nine native app flow cases passed on API35, including timed/manual
navigation, preserved playback/ranges/pins, saved-passage creation and repeat toggles,
study/replay, screen-off repeat and large text. Targeted reruns after final view changes
also passed; invalid saved passages say Update saved passage rather than Resume.
The word-study harness slows playback while opening a known middle line, preventing
accessibility-navigation latency from legitimately moving it onto a different replay
target. Controller/range/EOF/pin assertions remain intact.

All 425 JVM checks, signed APK/AAB builds and release-vital lint passed. Current
manual-passage screenshot inspected: one Practice entry, visible target/repeat state,
direct Speed, Hide beside lyrics, separate passage footer row removed. No database,
playback-service or lyric-timing changes. Publication and actual upgrade verified
separately. Physical-phone, TalkBack and Android16 review remain open.
