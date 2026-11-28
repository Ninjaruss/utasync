# Fixing one line, in one tap

**Status: proposed — not approved, nothing built.** Short design (small change).

## Intent, and the why

The owner's words: *something that is easy for users to use quickly while also ensuring
they can intuitively correct it.*

A song usually arrives nearly right — a catalogue record that is a little off, or (later)
a draft from an aligner. What makes it feel like work is that **there is no cheap way to
fix one line**. Today the only targeted repair is long-press → nudge screen → drag →
done, three actions and a context switch, and the only other route is `TapSession`, which
times lines strictly in order from line 0, so line 17 cannot be re-timed on its own.

L70 measured what that costs. Starting from an aligner's draft and nudging its wrong
lines costs **exactly as many actions as tapping the whole song from scratch** on the
worst of five songs — 1.00×. The same comparison with a one-tap per-line fix is 3.00× at
worst and 15× at best. The cheap half is missing, and it is the half that decides whether
the expensive half is ever worth building.

## Goals

- Fix one line's start in **one gesture**, without leaving the player.
- The gesture is the one the user already knows: tap when the line starts, as in Tap along.
- **Undoable**, because a mistimed tap must not cost more than the mistake it fixes.
- Works the same whatever timed the song — a record, an imported `.lrc`, or tapping.

## Non-goals

- No aligner. L62 and L63 stand; this does not revisit them.
- No interpolation to neighbouring lines. L64 measured that a line's timing is not
  predictable from its neighbours, and this must not re-import that assumption.
- Not a replacement for the nudge screen (frame-accurate adjustment at leisure) or for
  Tap along (timing a song from nothing). It is the missing middle.

## Anti-goal

**Any line the user did not touch silently changing its time.** That is the failure this
app has repeated most (the mixed-merge collapse, the prior-following lines), and a
correction tool that re-times its neighbours would be the same bug with a friendlier name.

## Approaches considered

| | how it works | why not |
| --- | --- | --- |
| **Tap a line while it plays** *(chosen)* | a mode in the player; a tap sets that line's start to the current position as a user anchor | — |
| Re-tap from line *k* | extend `TapSession` to start anywhere | fixes a run of lines, not one; the user must still tap every line after the broken one |
| Drag the line on a waveform | a second nudge screen, scrubbable | still a context switch per line, and the nudge screen already covers fine adjustment |

## The design

- A **Fix timing** toggle in the player, beside Tap along, enabled once the song has lines.
- While it is on and audio is playing, tapping a lyric line writes a `USER` anchor for
  **that line only**, at the current playback position. Nothing else moves; `applyAnchors`
  already resolves ordering and the minimum gap.
- An **Undo** action removes the most recent fix of the session.
- Leaving the mode is the exit; the toggle is the only state.
- The long-press → nudge path stays exactly as it is.

**Why a mode and not a bare tap:** tapping a line already means "play from here". Taking
that over would break playback control and make an accidental tap destructive. A mode
makes the intent explicit, and it is the pattern Tap along already established, so it is
one idea the user learns once.

**Decided, as the builder's calls, not the owner's:** the anchor is written at the raw
playback position with no reaction-time compensation, because `TapSession` does the same
and two different notions of "when I tapped" in one app would be worse than either;
and a fix replaces any existing anchor on that line, including a nudged one, which is
`TapSession`'s existing rule.

## What this does not settle

L70's verdict also turns on **how wrong a line must be before this user bothers to fix
it** — at >1 s the old affordance fails, at >2 s it passes. That number is a measurement
about a person, not a design decision, and it is not needed to build this. It is needed
before deciding whether an aligner is worth porting.
