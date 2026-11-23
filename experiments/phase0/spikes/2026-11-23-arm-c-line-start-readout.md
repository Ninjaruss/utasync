# Spike 2026-11-23b: arm C's line-start read-out

**Pre-registered before the first run.** Time box: one day. Follows the arm C spike
(`2026-11-23-arm-c-ctc-forced-alignment.md`, ledger L54), which **failed** its gate. That
failure stands; this is a separate variant with its own gate, not a re-score of that one.

## Observation (L54)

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

L54 recorded that **medleys 07–17 are contaminated for this fix**: diagnosing the failure meant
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
  leading-gap signature (L54). This variant cannot fix it and is not expected to.
- The baseline's own numbers on the fresh material, since the gate's clause 1 is an absolute
  bar and the paired improvement is the more informative figure.

## Result (2026-11-23): **PASS** — adopted as arm C's line-start rule

Frozen at commit `850ed2e` (`K` 3, `ABS_MIN` 3.0 s, `RATIO` 4). Fresh material scored once:
25 medleys at `--per 4`, 100 lines. Baseline and variant are read-outs of the same alignment.

| | p50 | p90 | worst | mean | ≤250 ms | ≤2 s | missing |
| --- | --- | --- | --- | --- | --- | --- | --- |
| baseline (first token) | 0.072 s | 0.857 s | 12.186 s | 0.690 s | 82/100 | 94/100 | 0 |
| **variant (gap-anchored)** | **0.067 s** | **0.357 s** | **1.588 s** | **0.152 s** | **85/100** | **100/100** | **0** |

| Clause | Bar | Result | |
| --- | --- | --- | --- |
| 1 | p90 ≤ 2.5 s | 0.357 s | MET (but see below) |
| 2 | p50 ≤ 0.25 s | 0.067 s | MET |
| 3 | no regression on already-right lines (development) | median move 0.0000 s; within-250 ms 26 → 27 | MET |
| 4 | no missing predictions | 0 | MET |

### One of my own clauses tested nothing, and the gate is weaker than it looks

**Clause 1 did not discriminate.** The baseline's p90 on this material is already 0.857 s,
comfortably under the 2.5 s bar, so clause 1 would have passed the *unmodified* arm C too. I
calibrated 2.5 s against the canonical evaluation split's p90 of 4.691 s (L54) without
noticing that `--per 4` puts four lines in a medley instead of six: six bad lines out of 100
is the 94th percentile, so a p90 cannot see them at all. The clause was aimed at a statistic
this material does not expose.

That is a flaw in my pre-registration, not a reason to restate the verdict. Clauses 2–4 are
met and were discriminating, and the paired evidence below is what actually carries the result.
Recorded so the next gate is calibrated against the material it will be scored on.

### What did discriminate: the paired comparison

Same audio, same posterior, same Viterbi path; only the read-out differs.

- **worst 12.186 s → 1.588 s**, **mean 0.690 s → 0.152 s**
- **lines over 2 s: 6 → 0**
- **6 of 100 lines moved. All 6 improved. None got worse.**

| song | line | baseline | variant | tokens dropped |
| --- | --- | --- | --- | --- |
| medley-16 | 1 | 12.19 s | 0.39 s | 2 |
| medley-20 | 3 | 10.71 s | 0.43 s | 1 |
| medley-14 | 2 | 9.49 s | 0.03 s | 1 |
| medley-25 | 1 | 8.35 s | 0.89 s | 1 |
| medley-07 | 2 | 8.00 s | 0.10 s | 1 |
| medley-12 | 1 | 6.98 s | 0.06 s | 1 |

The hypothesis is confirmed: the first token is the unreliable one, the rest of the line is
sound, and a line's own token rate is enough to tell which is which — **with no truth, no
audio and no model**.

### The flag is free and, here, exact

6 lines flagged; **all 6 had a baseline error over 2 s. Zero false alarms**, and no line over
2 s went unflagged. The flag is the same evidence the correction is made on, so it costs
nothing, and on this material it is a perfect detector of the failure it corrects. Reported,
not gated: 100 lines is far too few to claim a precision figure, and a detector tuned on
development against one latch should be expected to look better here than it will in general.

### Against ADR-0003's shape — closer, but not there

Reported only. PJS medleys are not the gate's material (it needs ≥3 *accompanied* medleys and
two real accompanied songs with blind human onsets; none of that exists yet).

- **85/100 within 250 ms** — ADR-0003 asks ≥85%. Met, exactly, on this material.
- **3 unflagged lines over 1 s** — ADR-0003 asks for **none**. `medley-01` line 3 (1.14 s),
  `medley-22` line 3 (1.10 s), `medley-23` line 1 (1.59 s). **This is what still fails.**

So the read-out takes arm C from "wrong by 12 s on 6% of lines" to "within 250 ms on 85% and
never worse than 1.6 s", and the remaining obstacle is no longer the latch but a handful of
lines a second out that the aligner does not know it got wrong. That is a different problem:
the latch was detectable from the token times alone, and these are not.

### What this does not change

- **Arm C's own gate stays failed** (L54). This variant was not scored on medleys 07–17 and
  cannot re-pass it.
- **Nothing ships.** The model states no licence; MMS is CC-BY-NC. Unchanged.
- **The material is a re-roll, not an independent corpus.** Same 100 PJS recordings, new
  arrangement. The honest next test is a different Japanese singing corpus, or `--bed` with
  openly licensed backing audio.
- `medley-05`'s **late** failure (L54) is untouched, as predicted. No late-mode failure appears
  in this material's variant results, but nothing here addresses that mode.
