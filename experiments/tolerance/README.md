# How wrong does a line have to be before you fix it?

**Written before any trial was generated (rule 3). Time box: one listening pass.**

## Why this number decides something

L70 scored approach B — an aligner's draft plus correction — against tapping every line,
and the verdict flipped on tolerance:

| what the user fixes | worst song | verdict |
| --- | --- | --- |
| every line over **1 s** out | 1.00× | **FAIL** |
| only lines over **2 s** out | 3.00× | PASS |

Nobody has measured which of those describes the owner. It is a fact about a person, not
about the model, so it cannot be derived from any run — it has to be observed.

## The instrument is the feature

A song is prepared normally, then a known offset is written onto each line as an **auto**
anchor. The owner plays the song once and uses **Fix timing** (PR #80) to tap the lines
that bothered them. A tap writes a **user** anchor over the auto one, so afterwards the
database says exactly which lines they chose to correct, and the key says how wrong each
one was.

This is deliberately the real task rather than a questionnaire: "would a 0.75 s error
annoy you?" asked in the abstract is not the same question as whether a 0.75 s error
annoys you while you are singing.

## Blinding

The owner does not see the key, is not told how many lines were moved, and is not told
the ladder of sizes. Offsets are assigned at random, signs included.

**I generate the key and therefore know it.** The owner is the one being measured and the
one who is blind, which is what the result depends on; but this is a single-rater,
single-run study by their own assistant, so it is a **screen, not a certificate** — the
same standing ADR-0007 gave its own LRC screen.

## Controls

A third of the lines get an offset of **exactly zero**. If the owner "fixes" those at a
similar rate to the perturbed ones, they are tapping along rather than judging, and the
run is void. Without controls this instrument would measure enthusiasm, not tolerance —
the same mistake L68 nearly made by counting results instead of right answers.

## The ladder

Offsets are drawn from ±0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0 s, plus 0 for controls.

An offset is only used if the moved line still falls strictly between its neighbours with
0.3 s to spare, because `applyAnchors` enforces order and would otherwise silently clamp
the shift, making the key a lie. Where the largest ladder value does not fit, the largest
that does is used; where none fits, the line becomes a control. Every clamp is recorded.

## How the answer will be read — written before the data exists

1. **Validity.** If controls are corrected at ≥ 20%, the run is void and nothing is
   concluded from it.
2. **The number.** For each offset size, the fraction of lines corrected. The reported
   tolerance is the **smallest size at which at least half the lines are corrected**.
3. **The decision it feeds.** Tolerance at or below 1.0 s → L70's first row stands and
   approach B stays failed on the affordances that exist. Tolerance at 2.0 s or above →
   L70's third row applies and an aligner's draft is worth revisiting. In between → the
   gate is reported as not settling it, rather than rounded to whichever side is nearer.
4. **Sign is reported separately.** Early and late are not obviously equally annoying, and
   if they differ, that is a finding about the product, not noise to average away.

## Limits, stated before the run

- One listener, one song, one pass. This is the owner's tolerance, not anyone else's.
- Fatigue and learning both run forward through a single pass; trial order is randomised
  but a single pass cannot separate them.
- A missed tap is indistinguishable from a tolerated line. The result therefore reads as a
  **floor** on tolerance, never a ceiling.
- Tapping to mark a line is itself effort, which may suppress corrections of small errors.
  That bias points the same way: toward over-stating tolerance.

## Reproduce

    node experiments/tolerance/perturb.mjs <songId>   # writes the offsets, saves the key
    # ... the owner plays the song once, using Fix timing ...
    node experiments/tolerance/score.mjs <songId>     # reads the taps back, prints the curve

The key lives in `.cache/tolerance/`, which is not committed.
