# Spike 2026-11-23b: arm C's line-start read-out

**Pre-registered before the first run.** Time box: one day. Follows the arm C spike
(`2026-11-23-arm-c-ctc-forced-alignment.md`, ledger L51), which **failed** its gate. That
failure stands; this is a separate variant with its own gate, not a re-score of that one.

## Observation (L51)

Arm C reached p50 0.056 s over 64 evaluation lines but p90 4.691 s, against a 2.5 s bar. The
tail is not a cascade. Every failing line sits between neighbours accurate to 0.0–0.1 s, and
the `tokenTimes` diagnostic shows **one or two leading tokens latching early while every later
token of the same line is correct**:

| song | line | truth | leading tokens | the rest |
| --- | --- | --- | --- | --- |
| medley-14 | 1 | 22.50 | **13.50** | 22.92, 23.16, 23.48 … |
| medley-17 | 1 | 30.93 | **22.20** | 31.82, 31.98, 32.16 … |
| medley-11 | 1 | 35.09 | **22.28, 22.48** | 35.50, 36.92, 37.40 … |
| medley-09 | 4 | 88.38 | **75.52, 76.08** | 89.10, 89.98, 90.28 … |
| medley-05 | 2 | 29.57 | **23.76, 23.88** | 29.68, 29.94, 30.26 … |

The latch reaches back 5–13 s, further than the 1.5–4.0 s inter-sentence gaps the corpus
builder plants, so the early token is landing inside the *previous* sentence's audio, not just
its silence. CTC permits this at almost no cost: once the previous line's tokens are emitted,
the next line's first token may be emitted at any later frame, and a frame that weakly matches
it is barely worse than a blank.

## Hypothesis

A line's start is currently read off its **first** token, which is the single least reliable
token in the line. The line's own internal token spacing (~0.3 s) makes a multi-second gap
*inside* its leading tokens self-evidently wrong, **with no truth required**. Dropping the
tokens before such a gap recovers the true start.

## Variant: gap-anchored read-out

A pure function of one line's token times — no audio, no truth, no model. Given `t[0..n-1]`:

1. `m` = median of all gaps `t[i+1] - t[i]` in the line (a robust estimate of its token rate).
2. Among the first `K` tokens, find the largest gap `g = t[j+1] - t[j]`.
3. If `g > max(ABS_MIN, RATIO × m)`, the tokens up to `j` are spurious: **start = `t[j+1]`**,
   and the line is **flagged**.
4. Otherwise **start = `t[0]`**, unflagged.

`n < 2` has no gaps: start = `t[0]`, flagged (a one-token line cannot be checked this way).

`K`, `ABS_MIN` and `RATIO` are fixed on the canonical **development** split (medleys 01–06)
and then frozen. They gate experiment behaviour, so CLAUDE.md rule 2 does not require a ledger
line for each; if this read-out is ever adopted into `android/align`, it does, and the ledger
entry for this spike records what was measured.

Because baseline and variant are two read-outs of the **same** alignment, one run yields both.
The comparison is paired by construction: same audio, same posterior, same Viterbi path, the
only difference being which token the start is read from. Nothing else can account for a
difference.

## Material, and what is and is not fresh about it

L51 recorded that **medleys 07–17 are contaminated for this fix**: diagnosing the failure meant
looking at those seven failing lines. They are not used here.

The gate is scored on medleys built at a different grouping, never aligned by arm C:

```sh
node experiments/phase0/pjs/buildCorpus.mjs .cache/pjs-src/PJS_corpus_ver1.1 \
  --per 4 --tag per4 --out .cache/pjs-per4 --ann-dir .cache/pjs-per4/annotations
```

**What this refreshes:** the groupings, so different sentences become the line-after-a-gap;
the planted gap durations, since the builder's seeded RNG stream advances differently; and
every line's neighbour, which is what the latch reaches into. The failure under test is a
property of a line's *context*, and every context here is new.

**What it does not refresh:** the recordings. PJS is 100 sentences and arm C has now been run
over all of them, so this is a re-roll of the arrangement, not independent audio. Stated
plainly rather than claimed as a held-out set. A genuinely independent test needs a different
Japanese singing corpus, or `--bed` with openly licensed backing audio (none is on disk, and
sourcing it is an "ask first" under rule 5).

`--ann-dir` and `--tag` were added to the builder for this, because medley ids are positional:
a `--per 4` run would otherwise renumber the medleys and **silently overwrite the 17 committed
annotations** of the canonical corpus. The README documented only the orphans such a run leaves
behind, not the overwrite.

## Gate

Scored once on the fresh material, with `K`, `ABS_MIN` and `RATIO` frozen from development:

1. **p90 ≤ 2.5 s.** The clause arm C failed; the whole point of the variant.
2. **p50 ≤ 0.25 s.** The fix must not buy the tail by smearing the median. Arm C's p50 was
   0.056 s, so this is a generous ceiling — but a read-out that moves every line a little to
   rescue seven is not an improvement, and p50 alone would not show it.
3. **No regression on lines that were already right.** On the canonical development split
   (01–06), among lines whose *baseline* error is ≤ 0.25 s: the median |variant − baseline|
   start is ≤ 0.02 s (one frame), and the count within 0.25 s does not decrease. A read-out
   must not move lines it was not meant to fix.
4. **No missing predictions** on the fresh material.

**All four → PASS.** Anything else → **FAIL**, recorded, and the read-out is not adopted.

Passing does **not** re-pass arm C's own gate, which stays failed, and does not make anything
shippable: the model still states no licence.

## Reported, not gating

- How many lines the detector flagged, and how many of those were actually wrong. The flag is
  a free confidence signal and its precision matters for the app, but it is not what is being
  gated here.
- Whether the **late** failure mode persists. `medley-05` line 4 was 2.00 s late with no
  leading-gap signature (L51). This variant cannot fix it and is not expected to.
- The baseline's own numbers on the fresh material, since the gate's clause 1 is an absolute
  bar and the paired improvement is the more informative figure.

## Result

_(to be written after the run, pass or fail)_
