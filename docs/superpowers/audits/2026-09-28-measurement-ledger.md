# Measurement ledger

**Created:** 2026-09-28 (plan item W0.8,
`docs/superpowers/plans/2026-09-28-automatic-sync-accuracy.md`)

Every number that a threshold, a policy decision, or a piece of user-facing copy rests
on gets an entry here: **what was measured, by what instrument, whether it is
reproducible from the repository, and what requirement it serves.** Refutations are
appended, never silently replaced — because this project's own history is that
*"every prior round that shipped a threshold on judgement had it later refuted by
measurement"* (`docs/superpowers/audits/2026-08-18-version-aware-sourcing.md:12`).

## Rules

1. A threshold set to an *observation* is not a requirement. Label which it is. When a
   bound is set to the current measurement, say so and say what the real target is.
2. An entry marked **UNSOURCED** is a claim without a measurement. It may not be cited to
   justify refusing to change behaviour. Either reproduce it, or withdraw it.
3. An entry marked **CONTRADICTED** means a later measurement disagrees. Keep both, with
   the conditions under which each holds — do not delete the loser.
4. Instruments that assert nothing (print-only scripts) do not qualify as sources.
   `scripts/audit-vs-lrc.mjs` was print-only until 2026-09-28; it now also drives
   `tests/ai-pipeline/lrc-truth.test.ts`.

---

## Entries

### L1 — "LRCLIB timings are typically about a second out (median 0.24–0.73 s after one constant shift)"

- **Cited at:** `src/core/types/index.ts:170-177` (`timingSource` doc) and
  `src/player/alignmentPolicy.ts:29-43`, where it is the stated basis for refusing to
  auto-align already-timed lyrics.
- **Instrument:** none found. `grep -rn '0.24\|constant shift' docs/` returns nothing; no
  audit, plan, spec, or test records it; `git log -S` finds no commit introducing the
  estimators it also refers to.
- **Status:** **UNSOURCED.** Reproducible from the repository: no.
- **Why it matters:** this single unverified number suppresses the automatic path for the
  most common real case (a song whose lyrics came back from LRCLIB already timed), which
  is the capability the plan exists to build (see plan §0 and W1.2).
- **Action:** reproduce it against `scripts/align-mode-choice.mjs`-style instrumentation
  plus a timed fixture, **or** withdraw it and revisit `alignmentPolicy.ts:42`. Until then
  it must not be the reason no verification runs on timed lyrics.

### L2 — "Two Whisper-free estimators were measured and both missed by ~0.8 s"

- **Cited at:** `src/player/alignmentPolicy.ts:33-35`, immediately after L1, as the second
  support for the same policy.
- **Instrument:** none found; the estimators themselves are not in the tree.
- **Status:** **UNSOURCED.** Reproducible: no.
- **Note:** the plan's W1.2 Layer 1 does not depend on this being wrong. It depends on the
  estimator being *corroborated* by per-line onset structure and escalating when it cannot
  be — which is a different design from the two bare estimators this entry refers to.

### L3 — word timestamps: mean |err| 5.61 s / p90 16.90 s / 29 lines >3 s; segment: 0.74 s / 1.71 s / 1 line

- **Cited at:** `src/ai-pipeline/alignTimestampMode.ts:9-29`, justifying the shipped
  constant `'word'` on every transcribing tier.
- **Instrument:** unnamed in the comment; described as "the isolated vocal stem of
  tests/e2e stranger-than-heaven (same audio, same lyrics, same whisper-small — mode is the
  only difference)".
- **Status:** **SOURCEABLE but not reproducible from the repository** — the stem
  (`public/e2e/*.f32`) and the e2e audio are gitignored, and the script that would produce
  the numbers (`scripts/e2e-align-stem.mjs`) prints and asserts nothing.
- **CONTRADICTED on a different audio source, 2026-09-28** by
  `scripts/align-mode-choice.mjs` on the committed **mix** fixtures:

  | stranger-than-heaven config (mix) | verdict | absP90 | absWorst | no-evidence lines |
  |---|---|---|---|---|
  | word two-pass (the app path for this mixed sheet) | 0.729 | **4.13** | 9.16 | 30 |
  | segment two-pass | 0.729 | 6.50 | 12.35 | 27 |
  | segment medium | 0.729 | 8.36 | 12.35 | 21 |
  | word ja-only (not an app path) | — | **34.72** | 36.80 | 34 |

- **Reconciliation:** both are real and they are not in conflict — mode quality depends on
  the audio source. Word mode loses badly on the stem and wins on the mix; the reverse
  holds for recollect (verdict 0.453 word vs 0.736 segment; truth absP90 13.50 vs 6.04).
  A constant therefore cannot be right for every song, whichever value it picks.
- **Serves:** plan W1.1. Implemented as one automatic escalation under accept-if-better
  (`src/ai-pipeline/alignModeChoice.ts`), not as a changed constant — the constant remains
  the first rung.

### L4 — tap latency is "roughly 250–400 ms, and always in the same direction, late"; tapping ~4 flagged spots left 0.30 s mean start error, worst 0.82 s

- **Cited at:** `src/player/DragRetimeStrip.tsx:45-58`, justifying drag-to-retime over
  tap-to-commit.
- **Instrument:** "measured on a real song" — not named, not in the tree.
- **Status:** **SOURCEABLE but not reproducible from the repository.**
- **Serves:** the plan's perceptual contract C2. The 0.82 s worst line is the tightest
  product-side accuracy figure in the codebase, which is why C4 (worst line ≤1.0 s) is
  anchored near it rather than invented.

### L5 — labels catch 22 of the 41 'good' lines that start >1.5 s from truth

- **Cited at:** `src/lyrics/labelHonesty.ts:19-22`.
- **Instrument:** "Ground truth (LRC + caption onsets over the audit corpus)" — i.e.
  `tests/ai-pipeline/fixtures/lrc-truth/*` plus the AKFG caption onsets.
- **Status:** **SOURCED** (in-code), reproducible in kind.
- **Serves:** plan S7/W2.2. It is recorded here because it is a 54 %-recall detector being
  described in-code as a success; the recall number is the requirement to improve, and W2
  asks for it to be measured and asserted rather than restated.

### L6 — vocal isolation cost 15.4 s mean error against 2.8 s on the mix; 0 of 30 rows verified against 21

- **Cited at:** `src/ai-pipeline/stemQuality.ts:80-88` and
  `AutoAlignFlow.tsx`'s post-transcription stem guard.
- **Instrument:** live run on AKFG "Rock'n'Roll, Morning Light Falls on You" (THE FIRST
  TAKE).
- **Status:** **SOURCEABLE but not reproducible from the repository** (copyrighted audio,
  untracked).
- **Serves:** the existing stem-fallback guard, and plan W1.5 (per-song isolation
  decision). It is the reason "isolation is on by default" is safe, and the reason a
  per-song decision is worth building.

### L7 — absolute truth error, 2026-09-28 baseline (the plan's Phase 1 numbers)

- **Instrument:** `npx tsx scripts/audit-vs-lrc.mjs`, asserting via
  `tests/ai-pipeline/lrc-truth.test.ts` (9 configs). Formula in
  `scripts/lib/lrcTruth.mjs` (`scoreAgainstTruth`).
- **Status:** **SOURCED and reproducible.**
- **Serves:** the gate. Measured: guitar word absP50 0.29 / p90 1.93 / worst 2.55, offset
  +0.31 s (version-exact, so this offset is ours); guitar segment 0.39 / 2.29 / 5.83,
  offset +0.36; veil 0.26 / 0.98 / 1.91, offset −0.02; recollect 1.77 / 6.04 / 8.30,
  offset +0.15; stranger configs 1.20–2.15 / 4.13–34.72, offset +1.20…+1.40 (its LRC is a
  237 s edit of our 233.57 s audio, so much of that offset is a version difference).
  Only 44 % of guitar-loneliness word lines land within 250 ms.
- **Note:** the thresholds in `lrc-truth.test.ts` are these values plus ~10 % — they are
  ratchets, **not** requirements. The requirements are C1–C4.

### L8 — mode-selection thresholds (`alignModeChoice.ts`)

- **Instrument:** `scripts/align-mode-choice.mjs` (verdict vs truth, per mode, per song).
- **Status:** **SOURCED and reproducible.**
- **Serves:** plan W1.1. `MODE_ESCALATION_MIN_UNVERIFIED_SHARE = 0.2` is calibrated
  between the "already fine" case (guitar-loneliness: 7 of 47 = 15 %, and word mode IS the
  better mode there) and the doubtful ones (stranger 47 %, recollect 81 %).
  `MODE_ESCALATION_MIN_GAIN = 0.02` exists so a tie or a marginal gain keeps the run
  already in hand.

### L10 — global-offset estimator gates (`offsetEstimate.ts`)

- **Instrument:** `tests/ai-pipeline/tierA.audio.test.ts` (real committed audio, Tier A)
  plus `tests/ai-pipeline/offsetEstimate.test.ts` (constructed signals).
- **Status:** **SOURCED and reproducible.** The Tier A clips are generated from this
  repo's own code by `scripts/make-tier-a.mjs`, so they can be committed and re-derived.
- **Measured:** with a known 0.48 s lag planted in the claimed starts, the estimator
  recovers it to within **0.030–0.050 s** on all five unmasked clips — inside the
  perceptual contract's C1 (100 ms). On the clip whose carrier is masked inside the
  vocal band it returns **no estimate** (correct refusal). The gates are set from those
  measurements, not chosen:
  - `MIN_MEDIAN_RISE = 0.15` — measured 0.65–0.87 for carriers audible in the band,
    **0.023** for a masked one. Two orders of magnitude, so the margin is not delicate.
  - `MAX_SHIFT_SEC = 0.75` — identifiability, not cost. Onsets are ~1.4 s apart, so a
    1.4 s shift lands claimed starts on the *next* onset and scores equally: measured, a
    true −0.48 s and a spurious −1.84 s both scored a 0.857 median rise at a 1.00 onset
    share. Restricting the range to below half a line's spacing removes the ambiguity;
    anything larger is a version mismatch the caller must escalate.
  - `ALREADY_CONSISTENT_SEC = 0.08` — inside this, the estimator refuses, because
    shifting timings that already fit the audio is damage for no gain.
- **Serves:** plan W1.2 Layer 1, and the D3 decision to replace the unsourced policy at
  `alignmentPolicy.ts:42` with a cheap acoustic screen.
- **CAVEAT, and it is the important part:** this validates the estimator on *synthesized*
  carriers, which have onsets but no words. It says nothing about how the estimator
  behaves on real singing under real instrumentation. That requires the user's own
  recordings (Tier A `pendingUserRecordings`, plan W0.5) and is NOT claimed here.

### L11 — "a late ramp from line #31 onward (+24 s decaying to +2 s)" (the word-mode claim)

- **Cited at:** `src/ai-pipeline/alignTimestampMode.ts:9-29`, as the explanation for the
  word-mode failure and the reason segment mode is the recovery.
- **Instrument:** claimed to be the isolated vocal stem of the e2e fixture. That stem is
  **not in the repository** (`public/e2e/` is gitignored), and the script that would
  produce the number (`scripts/e2e-align-stem.mjs`) prints and asserts nothing — so the
  claim was unverifiable by anyone else.
- **Status:** **NOT REPRODUCIBLE from the repository**, and **REFUTED for committed
  data.** `scripts/align-drift-profile.mjs` (built for this, and now the gate for plan
  W1.1.1) fits a robust Theil-Sen drift on evidence-backed lines only:
  guitar word −0.007 s/line (−0.31 s across 45 lines), guitar segment +0.005, stranger
  word ja-only −0.010 (−0.55 s across 55), stranger word two-pass (the app path) −0.008,
  stranger segment two-pass 0.000, veil +0.001. **Nothing reaches the 1 s-across-the-song
  threshold where drift would be worth acting on.**
- **What the first version of the instrument got wrong, recorded because it is the
  pattern this ledger exists to catch:** least-squares on the same data reported
  −0.209 s/line for stranger word ja-only and −0.092 for recollect. Both were artefacts —
  the first driven by a single −36.8 s line, the second fitted to 10 points. A robust
  estimator plus a minimum-n floor and a total-magnitude threshold replaced it, and
  recollect now reports NOT FITTED instead of a number.
- **The real mechanism at stranger #31–#50:** those lines' signed error swings to −1…−3 s
  while their matched-span coverage is BELOW the evidence floor. They are interpolated
  across the alternate-take evidence desert (L3/L5's fixture problem), not carried by a
  drifting transcript clock.
- **Consequence for the plan:** **W1.1.1 (transcript ramp repair) is blocked, not
  pending.** A repair for a drift that cannot be demonstrated in any fixture has no
  instrument that could verify it, which is precisely the failure mode the accuracy plan
  exists to break. Do not implement it until committed audio (W0.5) makes the ramp
  measurable — or shows it is not there at all.

### L14 — the truth-free trust verdict: what it can and cannot certify

- **Instrument:** `scripts/align-trust-calibration.mjs` (against LRC truth) and
  `tests/ai-pipeline/alignmentTrust.test.ts` (contract). Module:
  `src/ai-pipeline/alignmentTrust.ts`.
- **Why it exists:** the product intent is "when there are no timed lyrics, the aligner
  does its best and is then AUTO-CORRECTED until the sync is accurate". A correction loop
  needs an acceptance test that works at runtime, where there is no answer key. The shipped
  per-line labels are not it — they are demotions tuned for zero collateral, catching 22 of
  41 known >1.5 s errors (L5).
- **Status:** **SOURCED.** The text half is reproducible from committed fixtures; the
  acoustic half needs `public/e2e/` audio (copyrighted, uncommitted) and is therefore
  **developer-run only**, like L3/L4/L6.
- **Measured, pooled over 8 configs, per tier, against truth:**

  | tier | n | p50 | p90 | worst | within 0.5 s |
  |---|---|---|---|---|---|
  | verified | 11 | 0.31 | **1.91** | **2.55** | **55%** |
  | weak | 258 | 0.94 | 2.88 | 12.35 | 35% |
  | unverified | 122 | 2.10 | **8.74** | 20.60 | 13% |

  Verified p90 is **4.6x** better than unverified, so the tiers genuinely rank true accuracy.

- **FINDING 1 — a text-only verdict cannot certify anything.** Built on transcript evidence
  alone it put **145** lines in `verified`, whose worst member sat **12.35 s** from truth,
  at 40% within 0.5 s. The line sat exactly on its own matched evidence; the *evidence* was
  12 s wrong. This is blindspot S2 reappearing inside the very module meant to detect
  misalignment, and it is the same root cause as the labels' 54% recall: text evidence
  validates an alignment against the **transcript**, never against the **recording**.
- **FINDING 2 — acoustic corroboration is what fixes it, and it is not optional.** Adding a
  single check — does vocal energy RISE across the line's start (the same statistic
  `offsetEstimate` uses, so the two modules agree on what an onset is) — moves the top tier
  to **11 lines, worst 2.55 s, 55% within 0.5 s**. The 12.35 s line is correctly demoted.
  The gate is strict: on guitar-loneliness it cuts 26 verified to 5, and on four configs to
  zero. Part of that strictness is the **mix** envelope, which the code itself calls the
  weaker source; a stem envelope would be a fairer test and is the next measurement.
- **FINDING 3 — no config converges, and that is a statement about the pipeline, not the
  threshold.** `converged` fired **0/8**, including veil, which is the *good* case (p90
  0.98 s, zero lines over 2 s). The threshold was deliberately left where it is: loosening
  it until it says yes is the threshold-laundering this ledger exists to catch. Consequence
  for the product intent: a correction loop **cannot terminate on quality today**. It must
  iterate while the verdict IMPROVES (`isBetterAlignment`) and report the residual
  honestly. The levers that would make convergence reachable are measured, not guessed:
  L12 (prior reconciliation, 8/8), L13 (medium's coverage: −7 no-evidence lines), the
  mode escalation already shipped, and a stem-quality envelope.
- **PRODUCT IMPLICATION, and it matters for copy.** "A line called verified is within 0.5 s
  55% of the time" is the reliability figure any UI would be claiming if it labelled rows
  `verified`. **55% is not good enough to show a user as an assurance.** The tiers are fit
  for *targeting repairs* and for *internal* accept-if-better decisions; they must not be
  surfaced as a per-line promise until the top tier is materially tighter.

### L15 — the stem envelope, and the two gates that cap convergence

- **Instrument:** `scripts/align-trust-calibration.mjs` (mix and stem sections).
- **Status:** **SOURCEABLE but not reproducible from the repository** — the stems
  (`public/e2e/*.vocals44k.f32`) are copyrighted and uncommitted. Numbers recorded, audio
  untouched, same rule as L3/L4/L6/L14.
- **Measured, same 4 configs (stranger x3 + veil), so the sources are comparable:**

  | acoustic source | verified n | p50 | p90 | worst | within 0.5 s |
  |---|---|---|---|---|---|
  | mix envelope | 6 | 0.75 | 1.91 | 1.91 | 33% |
  | **stem envelope** | **33** | 0.64 | 1.91 | 2.65 | **45%** |

  My hypothesis was that a stem would *tighten* the top tier. It does not — it **widens
  recall 5.5x at equal p90**. Both figures matter and the honest reading is the second one:
  a convergence signal needs lines it can actually verify, so the stem is the better source
  for a correction loop even though it is marginally noisier at the tail. (An earlier
  version of this table compared 4 stem configs against 8 mix configs, which was not a
  comparison at all; corrected before recording.)
- **FINDING — convergence is capped by TWO independent gates, and blending them hid the
  difference.** A line the transcript never reached can never be verified, however good the
  audio is, so measuring the verified share over all lines made convergence unreachable on
  any song with transcript holes — while holes are this corpus's dominant error term.
  Measured against a 70% share / 25% no-evidence requirement:

  | config | verifiedShare | noEvidenceShare | binding gate |
  |---|---|---|---|
  | veil word | 14% | 17% | **placement** (coverage is fine) |
  | stranger word two-pass | 3% | 41% | both |
  | stranger segment two-pass | 0% | 41% | both |
  | stranger segment-medium | 0% | 27% | both |

  So `verifiedShare` is now measured over ELIGIBLE lines with `noEvidenceShare` reported and
  bounded separately. That is not moving the goalposts: it separates "the transcript never
  reached this line" — a coverage problem that gap re-transcription or a better model
  addresses (L13) — from "the placement is not supported", a placement problem. Blended,
  no amount of placement work could move the number.
- **Still 0/8 converged**, for named reasons rather than one opaque shortfall. The levers
  are therefore specific: coverage work on the stranger/recollect configs (L13, gap
  recovery), placement work on veil.

### L19 — end-to-end: the echo is REJECTED by the shipped splice (L18's inference refuted)

- **Instrument:** `spliceGapAlignment` itself, called with a real prompted transcription —
  not a hand-rolled window. Real `whisper-small` via `scripts/lib/nodeWhisper.mjs`.
- **Status:** sourceable, developer-run (real audio + real model, both uncommitted).
- **Measured.** stranger-than-heaven, the largest detected hole `[39..44]` (a 25.0s slice,
  six-line prompt, all six lines at 0.00-0.58 evidence coverage before):

  | candidate | result |
  |---|---|
  | **prompted** (echo) | **accepted = false** — the echo returned DEGENERATE character-level chunks (`a`,`h`,`h`,`o`,`o`… with no usable timing), so `placementRealizesCoverage` rejected it |
  | unprompted | accepted = true |

- **So L18's inference was wrong and is withdrawn.** The backstop is
  `placementRealizesCoverage` in `gapRealign.ts` — the comment in `gapReanalyze.ts` claiming an
  echo "is still caught by accept-if-better below" is **accurate**, and the edit I made on the
  strength of L18 has been reverted to a correct statement. Fifth claim of my own that
  measurement overturned, and the second in two rounds.
- **What L18 still establishes:** the echo is real *at the transcription level* — verbatim,
  coverage 0.00 -> 1.00, including on a window Whisper itself labels non-vocal. The backstop is
  therefore a load-bearing check against a demonstrated failure, not a theoretical one, and it
  must not be weakened or replaced with anything that measures coverage of the prompt text.
  Why it held here (k character-level tokens rather than repeated whole lines) is not fully
  understood, and a different slice length or prompt shape could produce an echo whose timing
  is *not* degenerate. That is an open risk, not a closed one.
- **A separate suspicion the same run raised, INVESTIGATED AND NARROWED TO NOT-A-DEFECT.** The
  *unprompted* splice was accepted while placing five of six lines on the identical start time
  157.30s. I first recorded that as a defect ("gated on a fall in `needs_review` though the
  placement corroborates nothing"). Checking it properly at the layer where the claim lives:

  - The pass does **not** treat pileups as defects in general: `tests/lyrics/gapRealign.test.ts`'s
    own `badAlignment()` fixture is a pileup (GAP1 at 14.0, GAP2 at 14.1) and the suite asserts a
    clean re-transcript may be spliced over it. So "the candidate is a pileup" cannot be the
    rejection test without rejecting the pass's existing legitimate cases.
  - Corroboration across the six affected lines went **1.02 -> 0.96** — i.e. roughly unchanged,
    inside noise.
  - Net: the acceptance moved those lines to where their (weakly) matched words are. Whether that
    is worse than the interpolated spread it replaced is **unmeasured**, and a pileup guard would
    therefore be an unmeasured threshold of exactly the kind this ledger exists to prevent.

  Status: **not a defect on the evidence available.** Do not add a pileup guard to the splice
  acceptance without a measurement showing the pileup harms the listener more than what it
  replaced. (Item 3's calibrated verdict is the more promising place to act on pileups, because
  it grades lines rather than vetoing whole splices — and it already flags them as unverified.)

### L18 — lyric-prompt biasing FABRICATES, and the acceptance test cannot tell

- **Instrument:** real `Xenova/whisper-small` from Node via `scripts/lib/nodeWhisper.mjs`,
  extended to mirror the app's prompt path exactly (`decoder_input_ids` from
  `buildWhisperPrompt`, ISO language code for the prompt and the full name for the ASR, both
  as `whisper.worker.ts` does).
- **Status:** **SOURCEABLE, not reproducible from the repository** for the audio (real songs,
  uncommitted). Recorded because the conclusion concerns shipped code.
- **Measured, transcribed twice per window — unprompted vs prompted with the sheet line:**

  | song / line | unprompted | prompted | sheet coverage |
  |---|---|---|---|
  | stranger #43 | `(♪~)` — Whisper hears **nothing** | `(Hey) Oh, alright(お疲れ様でした)` | 0.00 -> **1.00** |
  | stranger #41 | `(Oh yeah)×5` | `Oh, yeah (Hey)` repeated | 0.63 -> **1.00** |
  | guitar #0 | `突然降る夜が散らかささもない…` (a garbled attempt) | `突然降る夕立 あぁ傘もないや嫌` repeated | 0.46 -> **1.00** |
  | guitar #1 | `いやいや、それのご機嫌なか知らない…` | `空のご機嫌なんか知らない(音楽)` | 0.73 -> **1.00** |

  The prompt produces a **verbatim echo of itself**, and it does so even on a window Whisper
  independently labelled non-vocal. Coverage goes to exactly 1.00 in every case, fabricated
  ones included.
- **CLAIM WITHDRAWN — see L19.** I first concluded from this that the shipped comment was
  false and that accept-if-better could not catch an echo. Reproduced through the shipped
  `spliceGapAlignment` (L19), it can and did. The transcription-level echo below is real; the
  inference I drew from it about the acceptance test was not. The comment was corrected twice:
  once wrongly, then back to an accurate statement that the backstop held on the measured case.
- (Original, now-superseded reasoning follows.) **THIS MAKES A SHIPPED COMMENT FALSE:**
  `src/ai-pipeline/gapReanalyze.ts:204` prompts the slice with the sheet lyrics and its comment
  asserts *"A hallucinated echo is still caught by accept-if-better below."* It is not:
  `spliceGapAlignment` accepts on **coverage improvement** (`PLACED_COVERAGE_IMPROVE_MIN 0.1`),
  and an echo drives coverage to the maximum. So the one mechanism that is supposed to catch
  fabrication is the one it defeats.
- **Blast radius.** Gap re-transcription is not an edge path: it runs in the fresh auto-align
  and again automatically once per song on open (`shouldAutoRecoverGaps`). For a song whose
  sheet matches the recording, the echo happens to be the right words and is probably
  harmless — but it also inflates coverage, which is the primary signal in the truth-free
  verdict, so the app would then report those lines as verified on the strength of text it
  supplied itself. For a song whose sheet does NOT match (stranger's alternate take — the very
  `30 of 59` lines with no evidence), it invents anchors on non-vocal audio.
- **Consequence for plan item 2.** The design I had next — prior-guided prompted windowed
  verification — rested on the prompt making lines anchorable. It does make them anchorable,
  by echoing whatever it is told. Item 2 therefore needs an acceptance signal that is
  **independent of the prompt text** (acoustic onset support, or corroboration by an
  unprompted pass) before it can be built at all. As specified it would have manufactured the
  evidence it was supposed to be verifying.
- **Not yet changed.** The minimal correction is to the acceptance test, not to the prompt:
  a prompted splice must be corroborated by something other than coverage of the text used as
  the prompt. A one-line comment fix is included here; the behaviour change is deliberately
  left as the next deliberate step rather than made in the same breath as the measurement.

### L23 — with the harm fixed, windowed verification has NO measurable benefit (item 2 closed)

- **Instrument:** the same real-audio harness as L22 (real `whisper-small`, LRC truth), after
  gating acceptance on the WHOLE-alignment verdict (`isBetterAlignment`) rather than only the
  local splice gate, and supplying the mix envelope so acoustically unsupported lines count too.
- **Status:** sourceable, developer-run.
- **Measured, same two songs, same 8-call budget:**

  | metric | guitar before | guitar after | veil before | veil after |
  |---|---|---|---|---|
  | absolute p50 | 0.39s | 0.39s | 0.26s | 0.26s |
  | absolute p90 | 2.29s | 2.29s | 0.98s | 0.98s |
  | worst line | 5.83s | 5.83s | 1.91s | 1.91s |
  | lines within 250ms | 39% | 39% | 50% | 50% |
  | lines with NO evidence | 4 | 4 | 12 | 12 |
  | accepted / rejected | 2 / 6 | | 2 / 6 | |

  `0 better, 0 worse` — every accepted verification left the metrics untouched.
- **So the whole-alignment gate is the correct acceptance rule, and it eliminates the L22 harm
  completely** (the 13.16s catastrophe is gone, no-evidence no longer rises). It also shows that
  the harm was **entirely** caused by accepting local improvements that were globally negative,
  which is exactly what the gate now refuses.
- **BUT there is no benefit to weigh against the cost.** Eight Whisper calls per song produced two
  accepted verifications and **zero** measurable movement in any metric on either song. Item 2 is
  therefore closed as **not worth shipping**, rather than as harmful.
- **A LEAD THIS RAISES, and it is about a SHIPPED path.** The gap pass (`reanalyzeGaps` ->
  `spliceGapAlignment`) uses only the LOCAL gate — the same one L22 showed accepts globally harmful
  splices for single-line verification. Gap re-transcription runs on every fresh align AND
  automatically once per song on open, so if the local gate is equally permissive there, a shipped
  path may be moving lines for the worse. **Unmeasured**, and it needs the same real-audio treatment
  before anyone touches it. Recorded as the next measurement rather than acted on.

### L22 — verdict-driven windowed verification makes real sync WORSE (item 2 refuted)

- **Instrument:** real `whisper-small` from Node driving `verifyWeakLines` with a node-backed
  slice transcriber, scored against LRC truth. Developer-run (real audio, real model).
- **Status:** **SOURCEABLE, not reproducible from the repository** for the audio.
- **Measured, guitar-loneliness, segment transcript, 8-line budget (~26s of Whisper):**

  | metric | before | after |
  |---|---|---|
  | absolute p50 | 0.39s | 0.43s |
  | absolute p90 | 2.29s | 2.29s |
  | lines within 250ms | **39%** | **33%** |
  | lines with NO evidence | **4** | **9** |
  | evidence-backed p90 | 2.29s | 2.32s |

  `accepted = 8, rejected = 0`. Of the accepted lines that have truth — **0 better, 3 WORSE,
  1 unchanged**, and line #0 (previously 0.17s off) was moved to **1.83s** off.

- **And it generalises, worse, on a second song.** veil, same procedure, 8-line budget:

  | metric | before | after |
  |---|---|---|
  | absolute p90 | 0.98s | **1.91s** |
  | **worst line** | 1.91s | **13.16s** |
  | lines within 250ms | 50% | 50% |
  | lines with NO evidence | 12 | 12 |

  `accepted = 7, rejected = 1`; of the accepted lines with truth, **0 better, 1 worse (line #14:
  0.76s -> 13.16s), 6 unchanged**. A line that was already right was moved thirteen seconds out.
  Two songs, two independent failures, with the worst-case error moving by 7x on one of them.
- **TWO CAUSES, and the second is the serious one.**
  1. The acceptance gate measures **corroboration of the line's own text**, which a prompt echo
     maximises. L19's single case — where `placementRealizesCoverage` rejected an echo — is
     **not representative**: here the same gate accepted 8 slices and none of them helped. L19
     narrowed L18's claim; L22 shows L18's concern was right in general and L19 was the lucky case.
  2. **Splicing a single-line window replaces the transcript words across that window, which
     dissolved the corroboration of ADJACENT lines** — no-evidence rose from 4 to 9. So a
     per-line operation with per-line acceptance can degrade lines it never examined. That is a
     structural hazard, not a tuning problem.
- **CONSEQUENCE: item 2 is NOT wired, and `verifyLines.ts` carries this measurement in its header
  as a do-not-wire warning.** Kept rather than deleted because its specs document the invariants a
  replacement must hold, and because the numbers are the reason to be careful. Nothing calls it.
- **What would have happened had it shipped:** a real user's previously-correct opening line moved
  1.8s out, and 5 further lines silently lost their evidence. This is the eighth claim or build of
  mine that measurement has stopped, and by a distance the most damaging one to have wired.

### L21 — gap re-transcription reaches only HALF of what the verdict distrusts

- **Instrument:** `.cache/verdict-vs-holes.mjs` (scratch; the numbers are what matter and the
  computation is two committed primitives — `enumerateGapHoles` and
  `AlignmentTrust.repairableLineIndices`).
- **Status:** **SOURCED and reproducible** from committed fixtures.
- **Why it was measured.** Plan item 2 was to add verdict-driven line selection to the existing
  prompted windowed verification. Before building it, the question is whether the verdict reaches
  anything structural hole detection misses — if not, the selector change would add nothing.

  | config | holes | repairable | inside a hole | **outside** |
  |---|---|---|---|---|
  | guitar segment | 3 (8 lines) | 29 | 8 | **21** |
  | veil word | 6 (10 lines) | 15 | 10 | **5** |
  | stranger segment two-pass | 9 (25 lines) | 46 | 24 | **22** |
  | stranger word two-pass | 9 (25 lines) | 39 | 23 | **16** |
  | recollect segment two-pass | 6 (21 lines) | 41 | 20 | **21** |
  | **total** | | **170** | **85 (50%)** | **85 (50%)** |

  Exactly half of the lines the verdict distrusts are never re-transcribed by the gap pass,
  because they sit outside any structural hole.
- **Consequence:** item 2(a) — verdict-driven selection — is justified with a number rather than
  an assumption, and `src/ai-pipeline/verifyLines.ts` implements it (budget-bounded, worst-evidence
  first, `transcribeSlice` injected so it is testable without a model). It deliberately delegates
  acceptance to the SAME `spliceGapAlignment` gate the gap pass uses, since that gate is what
  rejected the prompt echo in L19; inventing a second, coverage-based rule here would make the echo
  self-fulfilling.

### L24 — the shipped gap pass is SAFE but effectively inert on real audio

- **Instrument:** real `whisper-small` driving `reanalyzeGaps` itself with a node-backed slice
  transcriber, scored against LRC truth. Developer-run.
- **Status:** sourceable, developer-run (real audio + real model, uncommitted).
- **Why it was measured.** L22 showed `spliceGapAlignment`'s LOCAL gate accepting globally harmful
  splices for single-line verification. `reanalyzeGaps` uses that same gate, and it runs on every
  fresh auto-align AND automatically once per song on open — so the question was whether an
  always-on shipped path was moving lines for the worse.
- **Measured on three songs:**

  | song | holes detected | holes attempted | Whisper calls | lines retimed | verdict |
  |---|---|---|---|---|---|
  | guitar-loneliness | 3 | **0** | 0 | 0 | no measurable effect |
  | veil | 6 | 1 | 1 | 0 | no measurable effect |
  | stranger-than-heaven | 9 | 3 | 3 | 0 | no measurable effect |

  Absolute metrics were **identical before and after** on all three (guitar 0.39/2.29, veil
  0.26/0.98, stranger 1.50/6.50), as were the within-250ms shares and worst lines. Veil's
  no-evidence count moved 12 -> 11 and nothing else did.
- **CONCLUSION — the concern is refuted.** Across three songs and four attempted holes the local
  gate accepted **zero** splices. The always-on gap pass is not moving lines for the worse; it is
  barely moving anything at all. Nothing needs changing.
- **BUT the second half is a finding in its own right: gap recovery does almost nothing on this
  corpus.** Four Whisper calls (3-12s each) produced **zero** retimed lines, which means the
  user-facing "Recover N sections" affordance and the automatic once-per-song gap recovery
  currently change nothing on real material. The prompt's value claim — recovering unaligned
  sections — is not realised here, and that is worth knowing before investing further in it.
- **A shape asymmetry worth noting, because it explains the L22/L23 results.** Hole-shaped windows
  (multi-line prompt over a bounded hole) are accepted by this gate essentially never, while
  single-line windows on already-placed lines produced accepts (harmful under a local gate, neutral
  under a whole-alignment one). The prompt shape drives the behaviour, so results from one shape do
  not transfer to the other — a caveat that applies to any future evaluation of either.

### L30 — attribution, finally measured: the app is not the outlier, except on guitar where it is (the last gap)

- **Instrument:** `scripts/align-stem-forced-truth.mjs` (+ `scripts/transcribe-stem.mjs` to cache the
  model's word timestamps). A model-based forced alignment: the lyric sheet is aligned GLOBALLY
  against the word stream Whisper produces from the **isolated vocal stem**, and each line's start
  is scored against the stem word its own opening matched. Three columns on that one arbiter: the
  app's starts, the sourced LRC's starts, and a bootstrap interval. Reproduce:
  `npx tsx scripts/transcribe-stem.mjs public/e2e/<song>.mp3.vocals44k.f32 .cache/stem-words-<song>.json`
  then `npx tsx scripts/align-stem-forced-truth.mjs`. Both are in `npm run audit:accuracy`.
- **Status:** **SOURCED and reproducible**, with its own quality gate (below). This is the instrument
  L28 said was needed, and it answers the question L28 could not.

| song | judgeable lines | app lag vs singing | LRC lag vs singing | app p50 | LRC p50 | app ≤250ms | LRC ≤250ms |
|---|---|---|---|---|---|---|---|
| veil | 24 of 48 | **+0.04 s** (CI −0.02…+0.30) | **+0.31 s** (CI +0.04…+0.43, significant) | 0.30 | 0.36 | 46% | 29% |
| guitar | 24 of 47 | **+0.30 s** (CI +0.04…+0.57, significant) | +0.10 s (CI −0.36…+0.36) | 0.49 | 0.47 | 21% | 29% |

**The attribution the LRC could never give.** On veil the human-sourced LRC is the one that is
reliably late (its own lag CI excludes zero) and the app is not; on guitar it is the other way
round — the app is reliably **+0.30 s late against the singing**, reproducing the +0.31 s the LRC
audit measured. Two unrelated arbiters agreeing on the same 0.3 s is the strongest form this claim
can take *for the placements this instrument was fed*.

**CORRECTED the same day, by the follow-up this entry does not contain: that +0.30 s belongs to the
AUDIT CORPUS, not to the app.** Both arbiters agreed because both were measuring the same stored
fixture transcript. Feed the same instrument a LIVE transcription of the same audio and the
lateness collapses to +0.08 s (L33). The correction is kept here rather than edited away, because the
mistake is instructive: a two-arbiter agreement is only independent if the two arbiters do not share
an input, and here they shared one.

**What is NOT a defect.** The per-line scatter (~0.3 s p50) is shared: on guitar both columns sit
0.47-0.49 s p50 from where the model hears the word start, and the paired per-line difference is
insignificant on both songs (veil median 0.000 s CI −0.32…+0.10; guitar −0.04 s CI −0.16…+0.26).
So the scatter is the resolution at which "where does this line begin" is defined by a human
tapper, by our aligner, and by a third method — not a signature of our error.

**Robustness.** The verdict does not depend on the anchor rule: at `--anchor-head=1,2,3,5` the app's
p50 stays 0.24-0.39 against the LRC's 0.35-0.44, its ≤250 ms share is higher in all four settings,
and every per-line CI spans zero. The arbiter's own quality is checked and reported: anchors land on
the line's own opening (offset p50 0 of ≤2 allowed), implied sung intervals are physically possible
(p50 3.5-4.3 s, **0 impossible anchors** on veil and guitar).

**Two things this instrument refused to measure, which is the point of the gate.**
`stranger` (coverage 25%, 1 impossible anchor) and a whisper-**medium** arbiter for veil (coverage
31%, 2 impossible anchors, p50 28.9 s) both print **NO VERDICT** and must not be quoted. Medium is
the more striking one: a better recogniser was expected to anchor MORE lines, and it anchored fewer
because its word timestamps on this stem include hallucinated non-monotone entries (`♪@29.98`,
`~@49.98`, a real word at `40.00`). Same lesson as L16, now on the arbiter side: bigger is not
better, measure it.

**Limits.** Whisper's word boundaries carry their own error of order 100-300 ms, applied to both
columns by the same model, so the comparison and the intervals are sound while no single line is
ground truth. Only ~half the sheet is judgeable — the model does not hear every line — which is why
the per-song intervals are wide.

### L31 — isolation ON is dramatically better than the mix on guitar (0.32 s vs 0.85 s p50, 1.58 s vs 10.73 s p90)

- **Instrument:** `scripts/e2e-align-stem.mjs` vs `scripts/e2e-align.mjs` — the app's isolation-ON and
  isolation-OFF paths respectively, both run end-to-end with REAL Whisper, both scored against the
  same version-exact LRC, 36 lines each, differing ONLY in the audio they transcribe.
- **Status:** **SOURCED, one live run each.** Determinism is assumed (no sampling) and not re-run.

| guitar path | mean abs err | p50 | p90 | ≤100 ms | ≤250 ms | lines >1 s |
|---|---|---|---|---|---|---|
| **stem (isolation ON)** | **0.53 s** | **0.32** | **1.58** | **33%** | **43%** | **5** |
| mix (isolation OFF) | 2.19 s | 0.85 | 10.73 | 13% | 33% | 12 |

The isolation path also removes the late bias: its signed median error is −0.01 s against the mix's
−0.05 s, and on the stem the isolation-ON pipeline's own acoustic anchors fire (it is the only path
that applies them), which is what pulls the leading edges onto the vocal.

### L32 — the audit's stored transcripts are more favourable than a live transcription, by a wide margin

- **Instrument:** `scripts/align-ablation.mjs --axis=mode` (fixture transcripts) vs
  `scripts/e2e-align.mjs` (LIVE whisper-small on the same audio), same pipeline, same LRC truth.
- **Status:** **SOURCED, single run each side.** Flagged as a discrepancy with a named cause to test,
  NOT as a conclusion about the app: the fixture's transcription config is UNKNOWABLE by its own
  provenance record (`fixtures/transcript-provenance.json`).

| guitar, segment mode | p50 | p90 | ≤250 ms |
|---|---|---|---|
| fixture transcript (the ledger's baseline) | 0.39 | 2.29 | 39% |
| LIVE transcription of the same audio | **0.85** | **10.73** | 33% |

Same nominal model and mode, same pipeline, same truth — so the difference is the transcript. The
app at runtime does what `e2e-align.mjs` does, not what the fixtures do, which means the ledger's
headline baselines (guitar p50 0.29 / ≤250 ms 44%, veil 0.26 / 50%) may **overstate what a user
actually gets on the mix path.** That implication is a hypothesis with a specific test, not a
finding: re-derive the fixtures from committed or reproducible audio and re-run the corpus. Until
then every fixture-based number in this ledger inherits the caveat, and L31's isolation comparison —
which is live on both sides — is the one that speaks to what a user hears.

### L28 — the AUDIO cannot arbitrate line starts at this scale; my first verdict said it could, and that verdict is withdrawn

- **Instrument:** `scripts/align-acoustic-onsets.mjs` (new). The app's own trusted DSP —
  `computeVocalActivity`'s per-frame spectral-flux onset curve and voiced-run envelope — computed
  from the isolated vocal stems, scoring **three columns on the same arbiter**: our line starts,
  the sourced LRC's line starts, and a **chance-level null** of random times in the same track.
  Written to break the definitional deadlock the LRC audit cannot break (a 250 ms disagreement with
  a human tapper could be our error or a convention difference). Reproduce:
  `npx tsx scripts/align-acoustic-onsets.mjs --sensitivity` (needs the uncommitted stems).
- **Status:** **SOURCED and reproducible**, and its verdict is **that no verdict is available from
  this signal.** The route is closed rather than left open.

**What the first version of this instrument concluded, and why it was wrong.** It reported
`app -> audio p50 0.042s` against `LRC -> audio p50 0.063s` on veil and printed *"the app is CLOSER
to the audio than the LRC"* — a headline finding, and false. The metric was `nearest flux peak
within 1s`, and a sung Japanese vocal stem yields a flux peak every **0.17–0.19 s** (1153 peaks in
229 s on veil, 1399 in stranger). With peaks that dense, a **random time** lands within 0.042 s of
one — which is exactly what the app scored. I added the null model before believing the number, and
the null is what killed it:

| song | arbiter | app p50 | LRC p50 | **CHANCE p50** | reading |
|---|---|---|---|---|---|
| veil | stem | 0.042 | 0.063 | **0.043** | app = chance |
| stranger | stem | 0.054 | 0.034 | **0.042** | LRC ≈ chance |
| guitar | mix (weak) | 0.052 | 0.051 | **0.048** | both = chance |

Neither column beats a random timestamp, so **the metric measures the peak spacing and nothing
else.** The `--sensitivity` run confirms it is not a threshold artifact: at floors of 10%, 20% and
40% of the flux p90 the numbers stay at chance, and the app-vs-LRC ordering **flips** (veil favours
the app, stranger and guitar favour the LRC). A metric whose verdict depends on an arbitrary floor
and whose values sit on the null is not evidence in either direction.

**The second metric, and why it is unsampleable.** Voiced-*run* boundaries do have the resolution
the question needs (runs are seconds long). But the lines that could be judged by them are the ones
that begin a new sung stretch, and there are almost none: **4 of 48 lines on veil, 1 of 59 on
stranger, 0 of 36 on guitar** had a run start within 1 s. Runs merge across the whole vocal
(p50 run length 9.6 s on stranger, 225.9 s on the guitar mix), so a line start almost never
coincides with one. The one "app beats chance" line in stranger's output rests on **a single line**
and is not a result.

**What this means for the accuracy claims, stated without softening.** The LRC comparison remains
the only arbiter available, and its numbers stand unchanged: veil systematic −0.02 s, guitar
+0.31 s late, per-line p50 0.26–0.29 s, ≤250 ms 44–50%. What this entry establishes is that the
*disagreement* half of those numbers cannot be attributed by any DSP available here — not that the
app is fine. Ratifying C1–C4 still needs an ear, and now for a measured reason rather than an
assumed one: the only non-opinion source available resolves onsets ~20× finer than the question
being asked, and the coarser one is too rare to sample. A phoneme-level **forced alignment** against
the sung audio is what would close it, at model cost — **and L30 is that instrument, built and run**:
Whisper's word timestamps on the isolated stem, aligned globally to the sheet. It can judge about
half the sheet per song, and it attributes the disagreement per song rather than reporting an
unattributable distance.

### L35 — isolation does NOT help the whole song: it is a TAIL fix, and on an already-decent song it makes most lines WORSE

- **Instrument:** the same live `e2e-align.mjs` (mix) vs `e2e-align-stem.mjs` (stem) runs as L34, now
  compared PER LINE rather than by summary. 30/38/49 lines scored in both runs of each song.
- **Status:** **SOURCED, reproducible.** It **changes L34's recommendation**: an unconditional one-tap
  "re-align with isolation" would be a net loss on a song whose mix alignment is already good.

| song | lines | improved | worsened | unchanged | mean gain on improved | cost on worsened | already-good (<=0.25s) | of those worsened | >1s lines | fixed to <=1s |
|---|---|---|---|---|---|---|---|---|---|---|
| guitar | 30 | **24** | 5 | 1 | **-2.61 s** | +0.89 s | 10 | 2 | 12 | **8** |
| veil | 38 | 9 | **18** | 11 | -0.38 s | +0.47 s | 20 | **11** | 4 | 1 |
| stranger | 49 | **28** | 21 | 0 | **-1.56 s** | +0.69 s | 12 | 8 | 14 | **8** |

**Read it per song, because that is the whole point.** On guitar and stranger — where the mix
transcript is bad — isolation fixes 8 of the 12 and 8 of the 14 broken lines and the wins are large
(-1.56 to -2.61 s of mean error on the lines it improves). On **veil**, where the mix alignment is
already the best of the three (p50 0.23 s, only 4 bad lines against 20 good ones), isolation improves
9 lines and **worsens 18**, including **11 of the 20 lines that were already within 250 ms**. Its p50
degrades 0.23 → 0.35 s. What it still buys on veil is the tail: catastrophes over 3 s go 3 → 0.

- **What this means for the design, measured rather than assumed.** The recovery must not be offered
  on "a weak song" in general; it must be offered on a song with **catastrophes**, and the result must
  still be accepted only if it is better (the `isBetterAlignment` pattern). Both pieces already exist
  in the app — the trust verdict with `repairableLineIndices` (L14) and the accept-if-better gate —
  and the verdict is truth-free, so the choice is available at runtime. The missing wire remains the
  one L34 names: nothing asks for isolation.
- **Limits:** one live run per path per song, paired by line index on the same sheet and truth;
  a handful of lines per song are unscored (no LRC truth). No re-run for determinism.

### L33 — the +0.30s "defect" was the corpus: the app is LESS late against the singing than the LRC when fed a live transcript

- **Instrument:** `scripts/align-stem-forced-truth.mjs` with a new variant that feeds the app a LIVE
  transcription of the mix (`.cache/mix-words-guitar.json`, from `scripts/transcribe-stem.mjs`, which
  now decodes the mix as well as raw stems). Same song, same arbiter, same code, same 24 judgeable
  lines — the app's INPUT TRANSCRIPT is the only thing that changes.
- **Status:** **SOURCED, reproducible**, and it **refutes the pick** this round was going to build:
  a systematic-offset correction for guitar. There is no +0.3 s of the app's to correct.

| guitar: the app's input transcript | app lag vs singing | app p50 | app p90 | app ≤250ms | verdict |
|---|---|---|---|---|---|
| stored FIXTURE (`transcript.segment.json`) | **+0.300 s** (CI +0.04…+0.57) | 0.488 | 2.165 | 21% | LRC closer |
| **LIVE** mix transcription | **+0.080 s** (CI +0.02…+0.20) | **0.137** | 14.600 | **58%** | **app significantly closer** |

So the live app is *better* than the human transcription on typical accuracy (p50 0.137 vs 0.470 s,
≤250 ms 58% vs 29%) and **significantly closer to the singing**. What it does NOT have is a tail:
with the live transcript p90 explodes to **14.6 s**, against 2.17 s for the fixture-fed placements.

- **Why this matters beyond guitar.** It is the second, independent instance of L32's discrepancy,
  and it reverses a conclusion rather than shading a number. Every "the app is late by X" claim in
  this ledger that was computed from a stored fixture is now suspect in the same direction, and the
  caveat in L32 ("may overstate what a user gets") is upgraded from hypothesis to measured, for
  guitar, on both axes: the typical error is *better* live and the tail is *far worse*.
- **Serves:** it kills the planned correction before it was built, and it names the real live failure
  mode as a TAIL rather than an offset — which is what L34 then measures a fix for.

### L34 — isolation ON removes the tail on all three songs (live, same truth)

- **Instrument:** `scripts/e2e-align.mjs` (mix, live Whisper) vs `scripts/e2e-align-stem.mjs` (stem,
  live Whisper) — the app's isolation-OFF and isolation-ON paths, scored against the same LRC truth.
- **Status:** **SOURCED, one live run per cell**, 36/48/59 scored lines.

| song | path | mean abs | p50 | p90 | >1 s | >3 s |
|---|---|---|---|---|---|---|
| guitar | mix → **stem** | 2.19 → **0.53** | 0.85 → **0.32** | 10.73 → **1.58** | 12 → **5** | 5 → **0** |
| veil | mix → **stem** | 0.79 → **0.52** | 0.23 → 0.35 | 1.87 → **1.33** | 7 → 8 | 3 → **0** |
| stranger | mix → **stem** | 1.74 → **1.30** | 0.54 → **0.39** | 5.65 → **2.86** | 18 → **15** | 8 → **5** |

**The consistent effect is on the tail, not the median.** Mean absolute error and p90 improve in all
three songs; catastrophes over 3 s fall 16 → 5 across the corpus (guitar 5→0, veil 3→0, stranger
8→5); p50 is a wash (better on guitar and stranger, slightly worse on veil, where the mix alignment
was already the best of the three). Since a line several seconds out is the failure a user actually
notices — and the one the labels catch (22 of 41) — this is the user-visible lever the accuracy work
has been looking for.

- **Cost, which is why this is a decision and not a default:** separation is the slow half and runs
  on the app's own ONNX worker. On this machine it took **1975 s (33 min)** for a 229 s track via the
  WASM path — and `scripts/separate-vocals.mjs`'s own "~15 min" note is stale by more than 2×.
- **Serves:** it makes isolation an evidence-backed recovery, at one tap rather than automatically
  (D9 — the unanswered escalation-cost ceiling). The gap it would fill is precise: both one-tap
  re-align banners in `PlayerView.tsx` re-run the flow on the SAME input and never request isolation.
  **But see L35 before wiring it: the benefit is a TAIL fix, and the gate must be "many bad lines",
  not "weak song" — on veil, isolation worsens 18 lines to improve 9.**

### L29 — two dead ends deleted, with the measurement that killed each

- **Status:** **DELETED on 2026-09-30 at the user's request.** Both modules were built, tested and
  green, and neither was wired into the app — which is the risk the deletion removes: a tested
  module nothing imports is the easiest thing for a future change to wire up by mistake
  (`verifyLines.ts` carried a do-not-wire warning in its header for exactly this reason). Recover
  either with `git show 54c6045:<path>`.

| module | specs removed | why it is dead |
|---|---|---|
| `src/ai-pipeline/offsetEstimate.ts` (166 lines) | 10 own + 6 in `tierA.audio.test.ts` | **Refused 20 of 20 recoverable planted offsets on real singing** (L17): the envelope statistic peaks ~1 s from the truth on one of two songs. Wiring it would have shipped a control that never fires and occasionally fires wrongly. |
| `src/ai-pipeline/verifyLines.ts` (237 lines) | 8 | **Made real sync worse** (L22): verdict-driven windowed verification was harmful under a local gate and still had no measurable benefit once the gate was fixed to the whole alignment (L23). |

- **What was deliberately NOT deleted:** the *measurements* (L17, L22, L23 remain), the Tier A audio
  coverage that used the estimator as a workload — its 6 offset specs went with the module, the
  file's remaining 5 audio-feature specs stay — and the plan's record of both dead ends. The ledger
  is the durable form of a dead end; the code was not.
- **Not reproducible any more:** L17's numbers can no longer be re-run, because its instrument
  (`scripts/offset-estimate-real.mjs`) went with the module. That is recorded in L17 rather than
  hidden, and the commit above holds the code.

### L27 — the render layer is CORRECT at 1x playback; L26's "stuck highlight" was the check's fault, and the check found a real defect instead

- **Instrument:** `src/dev/e2eSyncHarness.tsx` rewritten to drive the app's OWN transport
  (`button[aria-label="Start playback"]`, `button[aria-label="Rewind 5 seconds"]`) instead of
  writing `setPosition`/`syncPosition` directly, plus `?untimed=1` for the no-timing state.
  Driven by Playwright headless Chromium (`/tmp/pwcheck/sync-check.mjs`, `--autoplay-policy=no-user-gesture-required`)
  against `npx vite --port 5199`. Reports to `/__e2e-status` → `node_modules/.e2e-status.log`.
  Reproduce: `node sync-check.mjs guitar 232` and `node sync-check.mjs akfg 250` (wall-clock ≈ the
  seconds argument, since playback is 1x).
- **Status:** **SOURCED, reproducible, and now conclusive.**
- **Method.** Real playback at 1x. Every 200 ms: read the playhead, the store's `activeLine`, and
  the index of the row carrying the glow (`data-line-index`, added to the row for this check). The
  expected line comes from LRC truth with the app's own `VOCAL_ONSET_LEAD_S` imported (not copied),
  scored only ≥0.4 s inside a truth span so a boundary cannot be scored as a defect. A sample is
  discarded if the 100 ms engine tick lands mid-read.

| run | mode | scored | matched | store-vs-DOM | backward jumps | page errors |
|---|---|---|---|---|---|---|
| guitar (229 s), full song | timed | 524 | **524 (100%)** | 0 | 0 | 0 |
| akfg (393 s), first 250 s | timed | 394 | **394 (100%)** | 0 | 0 | 0 |
| guitar, 30 s | untimed | 86 | 86 | 0 | — | 0 |

Two songs rather than one, deliberately: guitar is timed from `syncedLyrics` text-matching and
akfg from `onsets` (six of them shared), so the two fixtures differ in span structure — and akfg
visits **17 distinct rows** against guitar's 7. Across both, **918 of 918 scored samples highlighted
the sounding line**. `storeActiveSeen` contains `-1` on both, i.e. the untimed gaps now claim
nothing rather than an arbitrary row.

- **L26's run 3 is REFUTED as an app defect.** The "highlight stuck on line 15" appeared whenever
  the check poked the playhead BACKWARD (201.2 s → 91.4 s) with no playback running; every
  subsequent sample reported the stale line. Driving the app's real transport, a full song plus 12
  backward seeks through the app's own rewind control produce **0 backward-jump violations and 0
  DOM-vs-store disagreements**. The observation was an artifact of the *measurement*, exactly as
  L26's own conclusion suspected but could not establish. The residual "7/21" number should not be
  quoted as evidence about the app.
- **What the check DID find — a real defect, fixed.** In `?untimed=1` (every line `{startTime: 0,
  endTime: 0}`, which is what `songBuilder` leaves after a fresh lyrics import and `TapSyncEditor`
  stores for every line the user did not tap), playback highlighted the LAST line for the whole song:

  | | glow samples | rows seen | verdict |
  |---|---|---|---|
  | before fix | **86 / 86** | `[46]` | the last of 47 lines glowed from 0 s onward |
  | after fix | **0 / 86** | `[-1]` | nothing is claimed, which is what "untimed" means |

  Cause: `lineEffectiveEnd` gave a line with no timing a span from `startTime` (0) to the next
  line's start, and for the last such line `Infinity`. The same rule also made a partially
  tap-synced song highlight an untimed line for the length of each gap — visible in the timed run
  above as `storeActive = 46` from 187.25 s to the end of the song and `storeActive = 3` from 0 s to
  14.83 s. Fix: `lineHasTiming` moved to the `lineTiming` leaf and `lineEffectiveEnd` returns the
  line's own start when it has no timing, i.e. an empty span. `linesVisited` on the timed run fell
  9 → 7: the two phantom rows are gone, and the 524 scored samples are unchanged, so the fix is
  **regression-clean on timed lines**.
- **Bite test.** Four of the five new specs in `tests/lyrics/lineTiming.test.ts` FAIL with the fix
  removed and pass with it; the fifth (start present, end missing → next-start fallback) passes in
  both states by design, because it guards against over-fixing.
- **Serves:** item 7 (the mandatory browser sync check) — now a verdict rather than an open
  question, and C1–C4's *render-side* half. The offsets C1 measures remain untested by ear (L9),
  and the verdict covers two songs, not the whole corpus: it is evidence about the render layer,
  which is song-independent, rather than about any one song's timing.

### L26 — the sync check now RUNS in a real browser; its first results are not yet interpretable

- **Instrument:** `src/dev/e2eSyncHarness.tsx`, reachable at `/?e2e=<song>&sync=1`, driven by
  Playwright headless Chromium against a local vite server; reports through `/__e2e-status` and the
  sink file `node_modules/.e2e-status.log`.
- **Status:** **RUNS and is reproducible**; its verdict is **not yet established**.
- **What it does.** Seeds lyrics ALREADY TIMED from `/e2e/<song>-truth.json` (so no model, no
  transcription, no WebGPU — the check is about the RENDER layer), samples the playhead inside each
  line, and reads back the highlighted line's text as rendered. 21 samples on guitar-loneliness,
  **0 page errors**.
- **Three runs, three different results, and two of the three were MY measurement's fault:**

  | run | passed | failure mode | cause |
  |---|---|---|---|
  | 1 | 0/21 | `rendered` had interleaved furigana (`春はると秋あき`) | **check defect**: `textContent` includes `<rt>` readings, so containment failed on every line with ruby. Fixed by cloning and stripping `rt`. |
  | 2 | 10/21 | 11 samples found NO active element | **fixture defect**: lines were seeded `endTime = start + 2`, but sampling targets a fraction of the gap to the NEXT line, so on wide gaps the playhead sat outside the line I had created. The app correctly highlighted nothing. Fixed by ending each line at the next line's start. |
  | 3 | 7/21 | active line **stuck** on one line (15) for every later sample, 18 through 38 | **UNEXPLAINED** — and it varies between runs, which is the signature of a race in the sampling rather than a deterministic app behaviour |

- **CONCLUSION — deliberately withheld.** Run 3 cannot yet distinguish a real render-layer defect
  (the highlight stops following the playhead) from a sampling race (a pending React commit or an
  animated scroll landing after the read). The pass count moving 0 -> 10 -> 7 with *different*
  failure modes is itself evidence that the method is not yet deterministic. **Reporting "7/21
  therefore the app has a sync bug" would be exactly the unverified leap this ledger exists to
  prevent**, and so would reporting "the app is fine".
- **THE NEXT STEP, specified.** Stop poking the stores and observe the app's own behaviour instead:
  start real playback, let the engine drive `position`, and sample the rendered active line against
  `position` as it actually advances, asserting a monotonic mapping rather than instantaneous
  agreement at a poked position. That removes both the race and the poked-state assumption in one
  move, and it is what "the highlight lands with the vocal" actually means.
- **What IS established:** the check exists, runs in a real browser engine with clean page health,
  and needs no AI, no model and no WebGPU. Item 7's browser half has gone from "asserted impossible"
  (L25: wrong) to "built, running, verdict pending".

### L25 — a real browser IS available here, and the app boots clean in it **(corrects my own claim)**

- **Instrument:** Playwright 1.49.1 (`chromium_headless_shell`) installed to a temp dir with
  `--no-save`, driving a local `vite` server. No repo dependency added; browsers cached under
  `~/Library/Caches/ms-playwright`.
- **Status:** **SOURCED and reproducible** on this machine.
- **I had claimed for several rounds that item 7's browser check "cannot run here".** That was
  wrong, and it was wrong in the specific way this ledger exists to catch: I asserted an
  impossibility without testing it. What was true is narrower — the DSH *in-app* browser needs
  per-origin approval from an interactive user (which is what round 5 recorded). A locally
  launched headless Chromium needs no such approval.
- **Measured:** the app loads at `http://localhost:5199/` with **0 page errors and 0 console
  errors**, `#root` present, and:
  - `AudioContext` constructs and runs: `sampleRate=48000, state=running`
  - `indexedDB` usable
  Both are the player's foundations, so a real sync check in a real engine is not merely possible
  but cheap: no model, no transcription, no WebGPU is required to verify that the rendered active
  line tracks the playhead.
- **What remains for item 7 is therefore NOT "impossible" but "not yet built":** a sync-sampling
  dev harness that seeds lyrics timed from `/e2e/<song>-truth.json` (the app already serves those
  files for exactly this purpose, and `src/dev/e2eFlowHarness.tsx` shows the seeding pattern) and
  reports the rendered active line per sampled playhead position through the existing
  `/__e2e-status` sink, plus a Playwright assertion against it. Reconciled recipe:
  `npx vite --port 5199 --strictPort`, then Playwright from a temp install, driving
  `/?e2e=<song>&…`. Recorded so the next round starts from a working setup instead of a claim.

### L20 — the truth-free verdict cannot drive a SONG-level alert (item 3 refuted, half-redirected)

- **Instrument:** `scripts/align-trust-calibration.mjs` (the ALERT THRESHOLD section).
- **Status:** **SOURCED and reproducible** from committed fixtures.
- **Why it was measured.** Item 3 was "surface the calibrated verdict in the off-timing banner
  instead of the 54%-recall labels". Swapping a number that drives a user-facing alert is a
  behaviour change, so the threshold had to be measured rather than chosen — and swapping it
  blind had already flipped a spec once.
- **Measured, per config: the candidate signals beside absolute truth error.**

  | config | repairable | noEv | verified | absP90 | truth says |
  |---|---|---|---|---|---|
  | guitar word | 85% | 6% | 18% | 1.93 | quiet |
  | guitar segment | **100%** | 6% | 0% | 2.29 | alert |
  | veil word | 90% | 17% | 14% | 0.98 | quiet |
  | stranger word two-pass | 98% | 41% | 3% | 4.13 | alert |
  | stranger segment two-pass | **100%** | 41% | 0% | 6.50 | alert |
  | stranger segment-medium | **100%** | 27% | 0% | 8.36 | alert |
  | recollect word two-pass | **100%** | 75% | 0% | 13.50 | alert |
  | recollect segment two-pass | **100%** | 42% | 0% | 6.04 | alert |

  No candidate threshold separates: `repairableShare >= 0.30` alerts on everything (85-100%
  *including* the quiet songs), `noEvidenceShare >= 0.25` misses guitar segment (6% while
  genuinely 2.29s out), and `verifiedShare <= 0.35` flags nothing useful because veil sits at
  14% while being the best song in the corpus.
- **The reason is saturation, and it is a statement about the pipeline.** The verdict marks
  85-100% of lines repairable on EVERY song, because the pipeline leaves most lines without
  full corroboration everywhere. A song-level aggregate with no dynamic range has nothing to
  discriminate with — the same underlying fact as `converged` being 0/8 (L15).
- **CONCLUSION — half of item 3 is refuted, the other half redirected.** The verdict is fit for
  **per-line targeting within** a song (it separates cleanly there: verified p90 1.91s versus
  unverified 8.74s, L14) and **not** for a song-level alert. So:
  - the off-timing BANNER keeps its existing signals, which are already the discriminating ones
    (`accurateRealignReason`'s weak-labels share and segment-blocks) and which item 6 has just
    given a one-tap action;
  - the calibrated verdict belongs on the **drag strip**, ordering which lines to offer — that
    is where "which line is wrong" is the question being asked.
- **Not wired as an alert trigger.** No alert trigger was changed, on the evidence above.
  **The drag-strip half was implemented in round 15** (`selectAnchorTargets` gained an optional
  `verdictFlagged`, supplied from the stored transcript in `PlayerView`), because that is the
  layer where the verdict separates. It closes a recall gap that was invisible to the user: the
  drag strip's filter admitted only lines the LABELS already distrusted, and those labels catch
  22 of 41 known >1.5s errors — so a line confidently called `good` while sitting seconds from
  the vocal could never be offered for re-timing at all.

### L17 — the envelope-based offset screen does not work on real singing

- **Instrument:** `scripts/offset-estimate-real.mjs` (planted offsets against real audio) and
  the curve diagnostic that followed it. **Both the instrument and the module it tested were
  deleted on 2026-09-30** (see the dead-ends section below) — recover them with
  `git show 54c6045:scripts/offset-estimate-real.mjs`.
- **Status:** **SOURCEABLE, not reproducible from the repository** — real audio, uncommitted, and
  the instrument no longer exists in the tree. Recorded so nobody rebuilds this.
- **Measured, planted offsets on real sung audio:** **20 of 20 recoverable cases REFUSED, 0
  recovered.** No wrong answers and no false alarms on the 5 already-correct cases — safe, and
  useless.
- **WHY, and it is the statistic rather than my gates.** At the TRUE alignment, the score curve
  should peak at shift 0. Measured:

  | statistic at true alignment | peak | value at 0 | ratio |
  |---|---|---|---|
  | guitar mix, onset w=0.5 | **0.00 s** ✓ | 0.0229 | 1.00 |
  | guitar mix, onset w=0.25 | 0.06 s | 0.0278 | 0.74 |
  | veil mix, activity w=0.25 | **1.04 s** ✗ | 0.0221 | 0.48 |
  | veil mix, onset w=0.15 | **0.92 s** ✗ | −0.0016 | −0.06 |

  The premise — "a line start is where vocal energy rises" — holds on guitar-loneliness and
  fails on veil, and the score magnitudes on real singing are 0.02–0.17 against 0.65–0.87 on the
  synthetic Tier A carriers. So Tier A validated the *plumbing* (envelope, windows, search,
  refusal logic) and could not have validated the *statistic*; that is exactly what Tier A's
  header says it cannot do, and the first real-audio test confirmed it.
- **REFUTATION.** I proposed this as "the single best lever" and the item that would reach the
  C1 target of a <=100ms systematic offset, and I argued it was uniquely valuable because it
  needs no Whisper and therefore works on the Manual tier. On real singing it does not work at
  all. It is **not wired**, and it must not be: a no-op would be harmless (`shouldEscalate`
  style refusal) but pointless, and any loosening of its gates to make it fire would move
  correct timings on the strength of a statistic that peaks a second away from the truth.
- **THE FRAMING THIS LEAVES.** The app already HAS a working offset estimator: `fitPriorTimeMap`
  (lyrics/lrcPrior.ts), which fits an affine map against **matched transcript evidence** and is
  the engine behind the 8/8 prior-reconciliation result (L12). My envelope version was an
  attempt to get the same answer without paying for a transcription. That attempt failed. So
  correcting already-timed lyrics is deliverable **only** via the evidence-based path, and its
  cost is one transcription — which reframes plan item 1 and promotes prior-guided windowed
  verification (item 2) to the primary lever, since that path can both DETECT an offset and fix
  it at a fraction of a full transcription.

### L16 — whisper-medium is NOT uniformly better, and L13 was too narrow

- **Instrument:** `scripts/align-ablation.mjs --axis=model`.
- **Status:** **SOURCED and reproducible** (committed fixtures).
- **Measured, stranger-than-heaven on the app's two-pass path:**

  | config | absP50 | absP90 | worst | evP90 | no-evidence |
  |---|---|---|---|---|---|
  | **small + word** (shipped default) | 1.46 | **4.13** | 9.16 | 3.30 | 30 |
  | medium + word | 1.58 | **12.35** | 14.82 | **12.45** | 26 |
  | small + segment | 1.50 | 6.50 | 12.35 | 3.30 | 27 |
  | medium + segment | 1.34 | 8.36 | 12.35 | 3.30 | 21 |

- **REFUTATION of L13.** L13 concluded from `segment ja-only` that "whisper-medium's benefit is
  anchoring, not timestamp precision" (no-evidence 33 -> 26, evP90 4.46 -> 1.79). That is true
  for a **ja-only segment** run and it is not true of the path the app actually takes. On the
  two-pass path medium leaves evP90 unchanged (3.30) while making absP90 *worse* (6.50 -> 8.36),
  and with **word** timestamps it is dramatically worse (absP90 4.13 -> **12.35**, evP90
  3.30 -> **12.45**). The narrow true statement is: medium improves coverage on a ja-only
  segment run. The general claim was wrong.
- **CONSEQUENCE — the promotion I proposed is refuted before it was built.** I offered
  promoting medium as the biggest user-visible lever, on the strength of L13. Measured, it
  would make the hardest song notably worse on the shipped word-mode default. So it was NOT
  wired. This is the third claim of my own that measurement overturned, which is the ledger
  working as intended rather than a defence of it.
- **A LIMITATION OF THE VERDICT, found by this measurement.** The truth-free comparator ranks
  no-evidence above the error tail, so on the segment pair it picks **medium** (lower
  no-evidence share) while truth picks **small** (better absP90) — it agrees on word, disagrees
  on segment. That ordering is *correct* for what the correction loop uses it for: a repair
  round that loses coverage IS a regression. It is **not** fit for choosing between two
  transcripts or two models, where a coverage gain can come with a much worse tail. Recorded so
  nobody reuses the verdict for model selection on the strength of the 3/3 mode result.

### L12 — reconciling against an already-timed prior beats aligning from scratch (8/8)

- **Instrument:** `scripts/align-ablation.mjs --axis=prior`; gated in
  `tests/ai-pipeline/lrc-truth.test.ts` ("a correctly-shaped prior never loses to aligning
  from scratch", 6 assertions over 3 pairs × 2 prior error sizes).
- **Status:** **SOURCED and reproducible.**
- **Measured** across 8 song-mode pairs, with the prior perturbed by a constant offset:

  | prior error | mean absP90 | better | tie | worse |
  |---|---|---|---|---|
  | +0.0 s (already exact) | 1.52 | 8 | 0 | 0 |
  | +0.3 s | 1.44 | 8 | 0 | 0 |
  | +0.7 s | 1.44 | 8 | 0 | 0 |
  | +1.4 s | 1.44 | 8 | 0 | 0 |
  | +2.5 s | 1.89 | 8 | 0 | 0 |

  Scratch mean absP90 across the same pairs: **5.47**. Individual examples: recollect
  segment two-pass p50 1.77 → **0.07** and within-250 ms 21% → **83%**; stranger word
  two-pass absP90 4.13 → **1.79**. Nothing got worse, at any error size. The jump at
  +2.5 s is `fitPriorTimeMap`'s own 2.5 s inlier tolerance, i.e. a tunable, not a cliff.
- **What it settles:** the policy at `src/player/alignmentPolicy.ts:42` — refuse to align
  lyrics that already carry timings — is not merely unsourced (L1/L2), it is **actively
  costly**. Reconciling against a prior is the single largest measured win in this ledger.
- **THE CAVEAT THAT KEEPS THIS HONEST:** the prior constructed here has **truth's relative
  structure** and only a constant offset. That is what a duration-matched catalogue entry
  *should* be; it is not proven to be. This entry says "reconciliation cannot lose to
  scratch when the prior's shape is right". It does **not** say real LRCLIB entries have
  the right shape, and must not be cited for that. Settling it needs a handful of real
  songs with a duration-matched catalogue entry — which does **not** require the user's
  singing.
- **Why it is not auto-applied yet:** running alignment costs a full transcription
  (minutes), and auto-applying a *shift* from `offsetEstimate` would mutate a user's
  timings on evidence from synthesized carriers only (L10). Both are gated on real-audio
  validation. Note the machinery already exists and is wired: `applyLrcPrior` runs inside
  AutoAlignFlow for any song with outside timing, so the prior-aware path is reachable
  today — the gap is discoverability, not capability.

### L13 — whisper-medium's benefit is ANCHORING, not finer timestamps

- **Instrument:** `scripts/align-ablation.mjs --axis=mode`.
- **Status:** **SOURCED and reproducible.**
- **Measured** on stranger-than-heaven, same lyrics, ja-only:

  | mode | absP50 | absP90 | no-evidence lines | evP90 |
  |---|---|---|---|---|
  | segment (small) | 2.15 | 32.39 | **33** | 4.46 |
  | segment-medium | **1.20** | **8.14** | **26** | **1.79** |

  Medium removes 7 lines' worth of evidence absence and cuts the evidence-backed p90 by
  60%. The dominant error term in this corpus is *lines the transcript never reaches at
  all* (34 of 59 on the worst config), not the precision of the lines it does reach — and
  the bigger model's real contribution is reaching more of them.
- **Serves:** the deferred D9 (escalation cost) and W1.5. It reframes the "high accuracy"
  option from a timestamp-fineness upgrade to a **coverage** upgrade, which is what a
  cost/benefit decision needs to know.

### L9 — perceptual contract C1–C4 (plan §3)

- **Instrument:** none yet. Proposed from L4 (the tightest product-side figure) and karaoke
  usability practice.
- **Status:** **UNRATIFIED.** Deliberately not presented as measured.
- **Serves:** plan decision item 1. Until ratified by ear on real songs, C1–C4 are a
  proposed requirement, and the ratchets in L7 are what CI can actually enforce.

---

## Refutation log

| date | entry | what happened |
|---|---|---|
| 2026-09-28 | L3 | The plan's first draft asserted the shipped word mode was catastrophic on the committed evidence. Measurement refuted it: on the mix fixtures word two-pass is the *best* of three (absP90 4.13 vs 6.50 vs 8.36). The stem measurement still stands. Corrected in the plan's §0 and recorded here. |
| 2026-09-28 | offset screen | I called the envelope-based offset screen "the single best lever" and the one thing that would reach C1, explicitly because it needs no Whisper. Measured on real singing: 20/20 refusals, 0 recoveries, because the underlying statistic peaks ~1s from the truth on one of two songs. Not wired. The working equivalent already existed and costs a transcription (L12/L17). |
| 2026-09-28 | L13 / promotion | I proposed promoting whisper-medium as the biggest user-visible lever, on the strength of L13's coverage finding. Measured first, as the plan requires: medium is *worse* on the shipped word-mode default (absP90 4.13 -> 12.35) and the truth-free verdict picks the wrong model on one of two pairs. Promotion not wired; L13 corrected to its narrow true form (L16). |
| 2026-09-28 | L12 | The plan's D3 assumed the replacement for `alignmentPolicy.ts:42` was a cheap *screen* (L10). Measurement showed the bigger prize is prior *reconciliation* (L12): 8/8 pairs improved, mean absP90 5.47 → 1.44. The screen is still what makes auto-application safe, but the ordering of W1.2's layers changed — Layer 3 is the highest-value part, and its machinery was already wired and unreachable. |
| 2026-09-28 | L11 | The plan's Phase-2 centrepiece (W1.1.1, transcript ramp repair) was designed around the "+24 s decaying to +2 s" ramp. Measuring it for the first time against committed fixtures found no meaningful drift anywhere. W1.1.1 is therefore blocked on real audio rather than queued, and the drift instrument became a deliverable instead of the repair. |
| 2026-09-28 | L10 | The first `MAX_SHIFT_SEC` (3.5 s) produced a confidently wrong answer on a masked carrier and could not distinguish a true −0.48 s shift from a spurious −1.84 s one. Both were measured, and the range plus the magnitude gate were set from those numbers. |
| 2026-09-28 | `bnd_measured` | Emitted as a *string* so it was exempt from the numeric guards, which let a corpus row be committed with **0** measurable boundary lines and eight vacuous `0 ≤ 0` assertions. Made numeric with a higher-is-better guard in `scripts/audit-corpus.mjs`, a coverage floor in `tests/ai-pipeline/corpus-scorecard.test.ts`, and an explicit `ZERO_COVERAGE_BY_DESIGN` set naming the one row allowed to score nothing. Both guards were verified to FAIL when coverage collapses (baseline raised above actual) and to pass when restored. |
| 2026-09-30 | L26 run 3 | "The highlight sticks on line 15 and 18 of 21 samples fail" was reported as an unexplained possible render-layer defect, with the honest caveat that a sampling race would look identical. Both halves resolved by L27: it was the check's own out-of-order store pokes, and real playback over a full song shows 524/524 correct with zero DOM-vs-store disagreements. The old pass counts (0/21, 10/21, 7/21) are measurement artifacts and are not evidence about the app. |
| 2026-09-30 | acoustic arbiter | I built an instrument to settle "does it line up" against the vocal stem instead of the LRC, and its first output said `the app is CLOSER to the audio than the LRC` (p50 0.042 vs 0.063 on veil). Withdrawn before it reached any summary: the flux peaks are 0.17-0.19s apart, so `nearest peak within 1s` lands within 0.042s for a RANDOM time. Neither column beats the null, and the ordering flips between floors. The route is closed (L28); the LRC remains the only arbiter. |
| 2026-09-30 | the +0.30s guitar defect | Reported to the user as "an attributable defect of ours, with a number to fix", on the strength of two arbiters agreeing (the version-exact LRC and the stem's word onsets). Both were fed the SAME stored fixture transcript, so the agreement was not independent. Feeding the app a live transcription of the same audio collapses the lag to +0.08s and reverses the verdict: the app is significantly CLOSER to the singing than the LRC. The correction is recorded in L30 and the measurement in L33; no correction was built. |
| 2026-09-30 | fixture transcripts | L32 flagged that stored transcripts are more favourable than live ones and named the implication a hypothesis. L33 makes it measured on the axis that matters: with a live transcript the app's p50 improves 0.488 -> 0.137s and its p90 degrades 2.17 -> 14.6s. "The transcripts flatter the app" is right about p90 and wrong about p50. |
| 2026-09-30 | whisper-medium as arbiter | Assumed a better recogniser would anchor MORE lines and tighten the interval. Measured: whisper-medium on the veil stem anchors FEWER lines than small (coverage 47% -> 31%), with hallucinated non-monotone word timestamps, and the quality gate refuses its verdict. The "bigger model = better instrument" assumption failed on the arbiter side exactly as it failed on the alignment side (L16). |
| 2026-09-30 | audit baselines | The ledger's guitar baseline (fixture transcript, p50 0.39 / p90 2.29 in segment mode) is not what the app produces at runtime: the same pipeline fed LIVE whisper-small on the same audio gives p50 0.85 / p90 10.73. Measured, not inferred (L32). The implication for the headline numbers is flagged as a hypothesis with a named test rather than asserted. |
| 2026-09-30 | untimed highlight | Found BY the browser check rather than by reasoning: a song with no timing highlighted the last lyric line for its entire length (86/86 samples), because `lineEffectiveEnd` invented a `[0, ∞)` span for a line that has none. Fixed in `lineTiming.ts`, verified 86/86 → 0/86 in the browser, 4 new specs fail without the fix. |


### L36 — Phase 0, arm D: Whisper known-text alignment is anchored to the audio (truth-free; NOT an accuracy result)

- **Date:** 2026-11-03. **Instrument:** `experiments/phase0/knownTextAlign.mjs` + `score.mjs`
  (whisper-small q8, cross-attention DTW over the forced lyric tokens, one ≤30 s window per
  line placed from a prior only). Runs: `.cache/phase0/runs/` (local; they contain lyric text).
- **Status:** **SOURCED, reproducible** given the local audio. **No human truth was used**, so
  this says nothing about the ADR-0003 gate. It answers a narrower question: does D land on
  the same audio position regardless of where it is told to look?
- **Measured (5 songs with catalogue LRC priors, 238 lines):**

  | song | D vs LRC median shift | D from LRC prior vs D from app-run prior, lines whose priors agree ≤1.5 s | planted +0.8 s recovered ≤0.25 s | planted −0.8 s recovered ≤0.25 s |
  | --- | --- | --- | --- | --- |
  | guitar-loneliness | −0.19 s | 100% (n=21), p90 0.06 s | 98% | 96% |
  | veil | −0.36 s | 93% (n=30), p90 0.10 s | 96% | 100% |
  | going-my-way | −0.24 s | 70% (n=27), p90 3.35 s | 81% | 84% |
  | stranger-than-heaven | +0.96 s (237 s LRC edit vs 233.57 s audio) | — | — | — |
  | recollect | −0.20 s | — | — | — |

- **Corroboration:** D moves veil's LRC 0.36 s earlier; L30's independent stem arbiter found that
  LRC +0.31 s late against the singing. Two unrelated instruments agree on sign and size.
- **Failure mode, measured:** the lines that do NOT recover move by exactly the planted shift,
  i.e. they follow the prior: line 0 of every song (no preceding context in its window), and
  two runs of consecutive lines in going-my-way (indices 12–13, 24–26). "Does the result move
  when the prior is nudged?" is therefore a usable, truth-free per-line reliability flag.
- **Not covered:** where the prior is many seconds off (app-run priors with p90 15–24 s
  disagreement), the window never contains the singing and D cannot recover — expected by
  design. Cost: 4–5.5 s per line on 2 CPU cores; peak memory >2 GB (killed in a 3 GB VM).
- **Next:** blind human onsets for these songs, then the ADR-0003 gate. Arm C (MMS) not run:
  model not cached, huggingface.co unreachable from the agent environment.


### L37 — a `♪` filler token does not fix prior-following lines; a free `pinned` flag detects them

- **Date:** 2026-11-04. **Instrument:** `experiments/phase0/spikes/2026-11-04-prior-following.md`
  (gate pre-registered before the run) and `gate-2026-11-04.mjs`.
- **Mechanism (measured):** every line that followed its prior in L36 was the first text in its
  window; its start equalled the window start exactly (shift −1.00 / −3.00 s).
- **Variant result: FAIL on all three gate criteria.** 6 of 16 target cases fixed (needed ≥12);
  going-my-way −0.8 s recovery fell 84% → 81%; baseline-stable going-my-way lines moved by a median
  0.10 s. The filler also hid the failures from the edge flag (caught 1 of 6). Not adopted.
- **Adopted instead:** `pinned` = start within 0.1 s of the window start. On the baseline runs it
  catches 8 of 10 planted failures and flags 0 of 136 stable lines (misses moved 0.26 s, at the
  0.25 s threshold). It is a truth-free per-line warning, not a fix; its value against human
  truth is reported by `score.mjs` (false confidence column) once marks exist.


### L38 — pinned lines fall back to the prior; PJS corpus prepared as label-free truth

- **Date:** 2026-11-04. **Change:** `knownTextAlign.mjs` now replaces a `pinned` start (within
  0.1 s of the window edge, L37) with the line's prior, keeping the raw value in `alignedStart`.
  Rationale is by construction, not measurement: a pinned start equals the window start
  (prior − 1 s or − 3 s), an artifact of where the window was cut, so the prior is never worse.
  Affects 1–7 lines per run (1 on veil, guitar, recollect, stranger; 6 on going-my-way).
- **Migration check:** existing runs were post-processed by `migrateFallback.mjs`; a full rerun of
  guitar-loneliness with the new code matched the migrated run exactly (max difference 0.0 s,
  47 lines), so migration is equivalent to re-running.
- **Not measured:** whether the fallback improves accuracy — that needs truth. Expected effect is
  a 1–3 s correction on each affected line toward the catalogue timing.
- **PJS:** `experiments/phase0/pjs/buildCorpus.mjs` turns the PJS singing corpus (CC BY-SA 4.0,
  arXiv:2006.02959) into multi-line "medleys" with measured onsets (phoneme labels if present,
  else energy onset on the solo recording) and a synthetic catalogue LRC as prior. Verified on a
  synthetic fixture (planted onsets recovered exactly). Not yet run on PJS: the corpus is only on
  Google Drive, which is blocked from the agent environment.

### L39 — `uncertainty: 0.3` on generated lrc-derived annotations (chosen, not independently measured)

- **What:** `scripts/lrc-to-annotation.mjs` writes `uncertainty: 0.3` (seconds) on every line it
  generates from an LRC.
- **Gates:** `withinReferenceTolerance` and `outsideInterval` in `scoreRun`
  (`scripts/lib/syncBenchmark.mjs`), i.e. how far a prediction may sit from an LRC onset before
  it counts as outside the reference's own error.
- **Rests on:** the measured LRC-vs-singing offsets already in this ledger, +0.31 s (L30, veil,
  version-exact LRC vs stem onsets) and -0.36 s (L36 arm D, veil). 0.3 s is chosen to bracket
  that magnitude. It was NOT independently measured, and per-song LRC offsets differ (L36 table
  spans -0.19 to +0.96 s). `lrc-derived` truth is a regression signal only and never certifies
  accuracy; only blind human onsets can.
- **Reproduce the evidence:** see L30 and L36; this entry adds no new measurement.

### L40 — `uncertainty` 0.02 s / 0.05 s on PJS corpus-onsets annotations (carried over from the builder, not re-measured)

- **What:** `experiments/phase0/pjs/annotation.mjs` (`UNCERTAINTY`) writes `uncertainty: 0.02` (seconds)
  on a PJS line whose onset came from a phoneme label file and `0.05` on one taken from an energy
  onset. These are the values `buildCorpus.mjs` already used; this entry only records what they rest on.
- **Gates:** the same tolerance logic as L39 (`withinReferenceTolerance` / `outsideInterval` in
  `scoreRun`): how far a prediction may sit from the onset before it counts as outside the
  reference's own error.
- **Rests on:** 0.02 s is the grain of the PJS HTS label files (onsets are read from `.lab`
  times, so the truth is as exact as the labelling; 20 ms is two 10 ms analysis frames, a
  conservative reading of that grain). 0.05 s is the energy-onset rule's own quantisation: first
  10 ms frame whose RMS exceeds max(8 x noise floor, 5% of peak) for 5 consecutive frames (50 ms),
  so the onset can sit up to one 50 ms sustain window from the true attack. Neither number was
  checked against listened onsets; both are far below the 0.25 s gate tolerance, so they only
  matter for how strictly a very tight score is read. Medley assembly adds no error: sentences are
  placed by sample index.
- **Reproduce:** download PJS (see `experiments/phase0/README.md`), run
  `node experiments/phase0/pjs/buildCorpus.mjs .cache/pjs-src`, and read the `method` field per
  line in `experiments/phase0/pjs/annotations/<id>.json` (`phoneme-label` vs `energy`); the
  thresholds are in `energyOnset` and `labelOnset` of `buildCorpus.mjs`. To test the energy rule
  against the label rule, run it on songs that have both and compare the two onsets: not done here.

### L41 — the ADR-0003 gate's thresholds: 250 ms, 1 s, 85%, and the song/line counts (judgements, not measurements)

- **What:** the restated gate in `docs/adr/0003-known-text-alignment-hypothesis.md`, as reported
  by `GATE` in `experiments/phase0/score.mjs`: a line start counts as correct within **0.25 s**;
  **≥85%** of scored lines must be within it; **no unflagged line over 1.0 s**; and, per certifying
  kind, **≥10 PJS `corpus-onsets` medleys (≥3 accompanied) totalling ≥60 lines** and **≥2 real
  accompanied `human-onsets` songs totalling ≥50 lines, ≥20 per song**.
- **Gates:** the Phase 0 decision (ADR-0003's pre-registered decision rule) and nothing else.
  These numbers do not gate app behaviour; no shipped code reads them.
- **0.25 s — a judgement, carried over from ADR-0003 (2026-11-03), not measured.** Nothing in
  this ledger measures how sharply a *sung* onset can be located, and sung onsets are soft: a
  melisma or a breathy consonant has no single correct instant. L30 (+0.31 s, veil, version-exact
  LRC vs stem onsets) and L36 (-0.36 s, veil, arm D) measure *catalogue-LRC-versus-singing offsets*,
  a different quantity, and do **not** support 0.25 s. What 0.25 s is bracketed against:
  - **above:** the `uncertainty` the human-onset worksheet already writes on every line, 0.25 s
    (`benchmarks/sync/annotations/will-death-poetry.json`). A threshold below a mark's own stated
    precision cannot be adjudicated by that mark, so 0.25 s is the *tightest* claim listened truth
    can make here — the gate reads "indistinguishable from the human mark, at the mark's own
    precision", which is also why the gate requires `uncertainty ≤ 0.25` on every scored line.
  - **below:** 0.3 s, the `lrc-derived` uncertainty of L39, which is *larger* than this threshold.
    That is the concrete reason `lrc-derived` cannot certify: it cannot adjudicate 0.25 s at all.
  - **comfortably clear:** 0.02 s / 0.05 s, the PJS `corpus-onsets` grain (L40), far finer than
    0.25 s, so corpus truth adjudicates the threshold with room to spare.
- **1.0 s — a product judgement, not measured.** A sung line typically runs 2–4 s, so a second of
  error puts the highlight a quarter to half a line out, which reads as "the wrong line". It is the
  magnitude the July 2026 audit used when it described the hidden ~1.18 s lag as a failure
  (40 of 59 lines over a second off). `score.mjs` separately reports unflagged error over **0.5 s**
  as "false confidence"; that column is diagnostic and is not a gate clause.
- **85% — a judgement, carried over unchanged from ADR-0003.** No measurement sets it. For contrast,
  `benchmarks/sync/manifest.json` carries a different and looser target for its own whole-song
  question (90% within 0.5 s, worst ≤ 2 s); the two instruments are not interchangeable.
- **The song and line counts — chosen for affordability and for coverage, not measured.** Spec §8.4
  records the owner's agreement to a large automatic set plus about two hand-marked songs. 2 songs
  x ~25 sampled lines x 2 listening passes is roughly 100 judgements; the previous gate's "≥10 songs,
  every line" is over 1,000, which is why it stood at zero for its whole life. ≥60 PJS lines over
  ≥10 medleys is one number, not two: `buildCorpus.mjs` defaults to `--per 6`, so 10 medleys is
  60 lines, and PJS ver. 1.1 yields far more than 10 at that setting for no listening cost; ≥3
  accompanied medleys is a judgement that an unaccompanied solo sentence over silence is too easy
  to stand in for J-pop, and is the minimum that makes the accompanied case more than anecdote.
  Per-kind clauses are never pooled, so the cheap evidence cannot carry the gate.
- **Reproduce:** `node experiments/phase0/score.mjs` prints every clause, the counts scored by kind,
  the shortfall and the verdict. The sampling rule that fixes "~25 lines a song" is written out in
  ADR-0003 and is computed from the lyric sheet alone. The bracketing figures above are L30, L36,
  L39 and L40 — this entry adds no new measurement.

### L42 — the constants that decide which lines the ADR-0003 gate exempts, and the medley prior it compares against: `PIN_SEC` 0.1 s and the planted offset/jitter 0.3 / 0.2 / 0.15 s (judgements, not measurements)

- **What:** three gate-bearing constants that had no entry until the gate was restated and began to
  turn on them.
  - `PIN_SEC = 0.1` (`experiments/phase0/score.mjs`): a line whose start sits within 0.1 s of its
    own window start counts as `pinned`, which makes it `flagged`, which **exempts it from gate
    clause 2 entirely** (no unflagged line over 1 s). It is a fallback only: a run that writes
    `pinned` per line is believed, and this constant decides the flag for older runs that carry a
    `window` but no `pinned` field.
  - the synthetic prior in `experiments/phase0/pjs/buildCorpus.mjs`: per medley a constant offset of
    `±0.3 s + 0.2 s · N(0,1)`, plus `0.15 s · N(0,1)` of per-line jitter. This is **arm B** for a PJS
    medley, so these three numbers set the bar clause 3 asks arm D to beat on `corpus-onsets`.
- **Gates:** the Phase 0 decision only (ADR-0003's pre-registered decision rule). No shipped code
  reads any of them; `src/` and `android/` are unaffected.
- **0.1 s — a judgement, not measured.** Nothing here measures how far a prior-following line
  typically sits from its window edge. What it is bracketed against:
  - **below:** 0 s is the literal reading of "the start sits on the window edge" (the README's own
    description of the flag). A strict equality test would miss a line the decoder placed one or two
    frames inside the edge, so the constant exists to tolerate frame quantisation: Whisper's
    timestamp grain is 0.02 s, so 0.1 s is five frames.
  - **above:** 0.25 s, the gate tolerance. A pin window at or above the tolerance would flag lines
    that are *correct* at the threshold, which would quietly widen clause 2's exemption; 0.1 s is
    comfortably below it.
  - **what is actually known about the flag:** L37 measured the flag as a whole (pinned or unstable)
    catching 8 of 10 planted failures with no false alarms, on one song. That is evidence the flag is
    useful, **not** evidence that 0.1 s is the right boundary, and the 10 planted failures were not
    re-run at other values of it.
- **0.3 / 0.2 / 0.15 s — judgements standing in for a catalogue LRC, not measured.** They were chosen
  to look like a hand-tapped LRC: a constant per-song offset of a few tenths of a second plus smaller
  per-line noise. The repository's own measured catalogue-LRC offsets bracket them loosely —
  +0.31 s (L30, veil, version-exact) and −0.36 s (L36) — and L39 puts an LRC's per-line uncertainty at
  ±0.3 s, so the planted numbers are of the right order. No distribution was fitted to any of that, and
  **arm B on a medley is therefore a stand-in, not a measurement of a real artefact** (ADR-0003 now
  says so beside clause 3).
- **Reproduce:** `PIN_SEC` and `isPinned` are at the top of `experiments/phase0/score.mjs`; the gate
  section prints the flagged count per kind, so the size of clause 2's exemption is visible in every
  report. The planted constants are the `offset` and `0.15 * gauss()` terms in `buildCorpus.mjs`, and
  each medley's own offset is written to `.cache/pjs/<id>.lrc.json` as `plantedOffset`. To test the
  pin boundary, re-score an existing run at other values of `PIN_SEC` and read the flagged count and
  the clause-2 column: not done here.

### L43 — Android waveform decode gate: a 4-minute file decodes in under 2 s (a judgement, not a measurement; currently UNMET on the emulator, UNTESTED on hardware)

- **What:** the pre-registered gate for `decodeEnvelope` (`android/playback/.../WaveformDecoder.kt`)
  in the Android correction plan, Task 2. The gate is "a 4-minute local file → 200 peaks/s envelope in
  **< 2 s** on a debug build, and envelope length within **50 ms** of the file duration". The 50 ms is
  10 peaks at 200/s, i.e. the envelope's own grain; the 2 s is the number this entry is about.
- **Gates:** whether the nudge screen (drag a line start along a waveform) may be built on this decoder.
  Nothing in `src/` or `android/` reads the constant; it is a go/no-go for the plan. CI asserts only a
  coarse real-time factor (< 10x audio length) so an order-of-magnitude slowdown fails (the assert runs after the decode returns; a hang is caught separately by a 180 s `withTimeout` around each test decode), and
  deliberately does **not** assert 2 s.
- **2 s for 4 min — a judgement, not measured.** It rests on a UX budget: the waveform should appear
  about as fast as the screen opens, and 2 s is roughly "the user does not feel a wait". Nothing was
  measured to derive it. It is expressed as ms because the plan wrote it that way; the portable form is
  a real-time factor: 2 s / 240 s = 0.0083.
- **Length (hardware-independent):** WAV, mono and stereo, 6 s and 240 s: exact. AAC-LC stereo
  (in-test `MediaCodec`+`MediaMuxer`): 6.000 s source → 1199 peaks, durationMs 5990; 240.000 s source →
  47996 peaks, durationMs 239978. Both inside 50 ms (10 / 22 ms short, i.e. 2 / 4 peaks).
- **Timings taken (every one; the device is in each row — emulator numbers are NOT hardware numbers):**

  | Input | Device | Warm-up? | Time | RTF | vs 2 s |
  | --- | --- | --- | --- | --- | --- |
  | PCM WAV, mono 44.1k, 240 s | EMULATOR (AVD sdk_gphone64_arm64, android-35, software GPU) | no (cold) | 6104, 9390, 6985 ms | 0.025–0.039 | over |
  | PCM WAV, stereo 44.1k, 240 s | EMULATOR (same) | yes (one prior decode of the AAC file) | 8164 ms | 0.034 | over |
  | AAC-LC stereo 128 kbps 44.1k, 240 s | EMULATOR (same) | yes | 31603, 49642, 43276 ms | 0.132–0.207 | over, 16–25x |
  | PCM WAV, stereo 44.1k, 240 s, **after loop change** (drain/feed with timeout 0, bulk buffer read) | EMULATOR (same) | yes | 5022 ms | 0.021 | over (gate: <2 s) |
  | AAC-LC stereo 128 kbps 44.1k, 240 s, **after loop change** | EMULATOR (same) | yes | 31203, 28131, 38622 ms | 0.117–0.161 | over (gate: <8 s) |
  | any | real phone | — | **not measured** | — | **untested** |

  The mono-WAV rows exercised the PCM pass-through path only (no compressed decoder), so they say
  nothing about real songs; the AAC row is the realistic input. The emulator runs software codecs on
  an Apple Silicon host; the relationship to a phone's hardware or NEON decoder is unknown and not
  assumed.
- **Loop-overhead experiment (gate written before the run: PCM WAV < 2 s AND AAC < 8 s).** Hypothesis:
  the 10 ms-timeout one-buffer-per-iteration loop, not decode, was the cost. One change (feed all free
  input buffers and drain all ready output with timeout 0; bulk-copy each output buffer to an array)
  gave PCM 8.2 → 5.0 s and AAC 31.6/49.6/43.3 → 31.2/28.1/38.6 s. **Both gates missed**: the loop is
  not the main cost on this emulator (PCM only improved ~40%, AAC within its own run-to-run spread). Not
  iterated further, by design.
- **`peaksPerSecond` = 200 (`WaveformDecoder.kt`, the default argument) — a judgement, not a
  measurement.** This entry's 50 ms length tolerance is derived from it (10 peaks at 200/s), so it
  has to be stated here. What it buys: one peak per 5 ms. The nudge waveform is 12 s wide
  (`NudgeWindow.SPAN_MS`, L45) on a phone screen of roughly 1080 px, so one screen pixel covers
  about 11 ms — two peaks. That is the point: at 200/s the picture is never the limit on what the
  eye can see, while the array stays small (a 4-minute song is 48 000 floats, 192 KB). Below about
  100/s a pixel would span a peak or more and attack transients would smear; far above 200/s costs
  memory for detail no pixel can show. Nothing was measured to pick it, and the decode cost is
  dominated by the codec, not by the bucketing, so changing it would not move the timings above.
- **`delay(2)` in the drain loop — a tuned number, not a measured one.** When a pass of the loop
  neither feeds nor drains a buffer it waits 2 ms rather than spinning. It was `Thread.sleep(2)`,
  which blocked a `Dispatchers.Default` pool thread (the pool is sized to the core count) inside
  this very loop; it is now `delay(2)`, which suspends instead. The 2 ms is unchanged and
  unmeasured: it is short enough to be well under one buffer of audio and long enough to stop a
  busy-spin. The timings in the table above were taken with `Thread.sleep`; the change can only
  free pool threads, not slow the decode, and it was not re-timed.
- **Open item — float-PCM branch untested.** The decoder has a `ENCODING_PCM_FLOAT` path (and a bulk
  float read); the emulator's decoders emit 16-bit, so it has never run. Needs a device whose decoder
  emits float, or a test that requests float output via `KEY_PCM_ENCODING`.
- **What is and is not known:** on the emulator the approach is well over the judged budget on realistic
  input. That is a finding about *this emulator*, not proof that a phone misses. It is not tuned.
- **Reproduce:** `cd android && ./gradlew :playback:connectedDebugAndroidTest`, then
  `adb logcat -d -s WaveformGate` (each line carries the device tag). Run it on a physical phone to
  fill the empty row; until then this gate is unmet and untested on hardware.

### L44 — Android `Scrubber.COALESCE_WINDOW_MS` = 60 ms (a judgement, not a measurement; never tried on a real player)

- **Where:** `android/playback/.../Scrubber.kt`. **Gates:** how often a drag on the nudge waveform
  issues a `seekTo`. The first position in a window seeks at once; later ones are held and only the
  latest is seeked to when the window ends. At 60 ms a drag is capped at ~16 seeks/s.
- **What it rests on:** a UX judgement. 60 ms is about four 60 Hz frames (3.6, rounded): short enough that the audio
  feels attached to the thumb, long enough that a drag emitting hundreds of events/s does not queue
  hundreds of seeks. Nothing was measured. It was deliberately **not** timed on the emulator or any
  player (L43's emulator timings are explicitly about that emulator, not hardware).
- **What the tests do and do not pin:** `ScrubberTest` uses a fake clock and a fake seek target. It
  proves the *coalescing logic* (one seek per window, last position wins, no seek after `stop`). It
  says nothing about whether 60 ms *sounds* right, or about real `MediaController.seekTo` latency.
- **Open item:** on a physical phone, drag over a song and listen. If audio lags the thumb or stutters
  with seek storms, adjust the constant and record what was heard here. Untested until then.
- **Reproduce:** `cd android && ./gradlew :playback:testDebugUnitTest --tests '*ScrubberTest*'`.

### L45 — Android nudge screen: `ScrubAudio.IDLE_PAUSE_MS` = 150 ms and `NudgeWindow.SPAN_MS` = 12 s (judgements, not measurements; drawn on the emulator, never heard)

- **Where:** `android/app/.../ui/ScrubAudio.kt`, `NudgeState.kt`. **Gates:** (1) `IDLE_PAUSE_MS`: how long a
  held finger keeps the player running before it pauses, so a stationary thumb repeats its spot instead of
  the song running ahead of it. Playback starts on the first drag event (a paused ExoPlayer is silent on
  `seekTo`) and the pre-gesture play state is restored on release. (2) `SPAN_MS`: seconds of song across
  the waveform; this bounds how far one drag can move a line (handle cannot leave the view).
- **What they rest on:** 150 ms is above the 60 ms seek window (L44) so normal movement never idles, and
  below a perceptible pause. 12 s is about two or three sung lines at the pace of the demo songs. Both are
  judgements; nothing was measured or listened to.
- **Hard numbers in the same change that are NOT judgements:** `MIN_GAP_MS` = 50 equals `applyAnchors`'s
  `minGapSec` default 0.05 (`NudgeStateTest.clampedTimeIsOneAlignLeavesAlone`); `FINE_STEP_MS` = 100 is the
  product spec's "±0.1 s".
- **`TimingResolver.MIN_PIN_GAP_MS` = 50 — the same rule, a third copy, and the one that guards the
  guarantee.** `android/data/.../TimingResolver.kt`. **Gates:** how far a conflicting later user pin is
  pushed forward in the resolved monotonic view when two user pins cross (the earlier line wins and the
  later one is clamped to at least this far after it), and whether an auto pin is considered to "fit"
  between its neighbours. It is not a tuned number: it is `applyAnchors`'s `minGapSec` default 0.05 s
  expressed in ms, so that a time this module stores is never one the `:align` module would move. The
  50 ms itself is `:align`'s, and is a floor on distinguishable line starts, not a measurement of
  anything in this project. All three copies are now pinned to `:align`'s default by tests:
  `NudgeStateTest.clampedTimeIsOneAlignLeavesAlone` and
  `TimingResolverTest.theResolversMinimumGapIsTheAlignModulesDefault`, which reads the default back out
  of `applyAnchors`'s behaviour rather than restating the literal. Changing one without the others now
  fails a test. **Reproduce:** `cd android && ./gradlew :data:testDebugUnitTest :app:testDebugUnitTest`.
- **Conflict rule: earlier-line-wins, with the data to change it now stored.** `AnchorEntity.writtenAtMs`
  (stamped by `SongDao.upsertUser`/`upsertAuto`) records when each pin was written, so "the most recent
  correction wins" is available whenever it is wanted. It was added while the database is still at
  version 1 with no installed base, so it cost a regenerated schema JSON and no migration. The resolver
  deliberately does **not** use it yet: no one has been observed hitting the case, and switching rules
  would change resolved times with nothing measured to say the new rule is better (rule 2).
  Earlier-line-wins is also order-stable — the view depends only on the pins, not on the order they were
  saved in. Not a permanent decision; the blocker is now a measurement, not a schema.
- **Open item:** on a physical phone, drag with the song paused and listen: does it sound under the thumb,
  does a held finger repeat cleanly, is 12 s too narrow. Record what was heard here.
- **Reproduce:** `cd android && ./gradlew :app:testDebugUnitTest --tests '*ScrubAudioTest*' --tests '*NudgeStateTest*'`
  (logic only; says nothing about how it sounds).
- **What was drawn (emulator-5554, API 35, `-no-audio`, 27 s TTS m4a):** Loading, Ready, Failed (missing
  file), a null-time line, portrait and landscape, a drag clamped at the neighbour, and Save writing one
  `anchors` row with `lines` unchanged. Two layout defects were found and fixed this way (no scroll; squashed
  progress indicator) plus a stale-state bug (handle stayed live after a failed decode). **Not heard:** the
  emulator has no audio, so nothing here says whether scrubbing sounds right; `IDLE_PAUSE_MS` and the
  `Scrubber` window remain untested by ear. **Not verified:** that Cancel restores the playhead (coded, not
  observed).
- **Known gap: reach.** A line cannot pass its neighbours (clamp) and lines sit ~3-5 s apart, so nudge
  reaches roughly +/-6 s at most, bounded by the neighbour clamp, not the 12 s view. Errors in the 6-24 s
  band measured in this project belong to tap-along (Task 5). **Nothing yet hands the user from one tool to
  the other**; today they must know. "Centre on playhead" moves the view, not the clamp.
- **Rotation (fixed in part).** Rotating used to drop an unsaved drag and re-decode. The proposal now
  survives rotation (`rememberSaveable`, re-applied when the state is rebuilt; observed on the emulator: New
  12.45 s kept after rotating). The **waveform still decodes again**, so a rotation mid-correction costs the
  decode time (28-49 s for a 4-minute file, L43) behind the Loading state; the handle works meanwhile.
- **Clamp outside the view (fixed).** When a clamp lands outside the window (reachable after "Centre on
  playhead"), the handle, original and neighbour lines are now pinned to the view edge instead of vanishing,
  and the status text sits in a minimum-height slot so a message appearing mid-drag does not shove the waveform
  under the finger. Observed: `pinned_clamp_outside_view.png` (handle at the left edge, New 12.45 s, clamp text).
  Pinning shows that a clamp happened, not by how much.
- **Playhead on Cancel (explained and fixed).** The restore was coded correctly all along; a second effect
  was undoing it. `PlayerScreen`'s repeat loop was declared ABOVE the early returns that hand over to the
  nudge and tap-along screens, so Compose kept it composed and seeking while those screens were open: with
  Repeat on, `onDispose` seeked back to the start position and the still-live loop seeked it away on the
  next frame. The same effect made the nudge handle jump out from under the thumb (`ScrubAudio` starts
  playback on the first drag; the loop then saw the position past the range and seeked back) and looped one
  line forever during tap-along, so a whole set of taps could be saved crammed inside a single line. Fixed
  by hoisting the `nudging`/`tapping` state above the loop and suspending the loop while either is up
  (Repeat stays on and resumes on return). Reproduced and then confirmed gone on emulator-5554.
- **Removing a pin (added).** The guarantee was only "a pin can never be lost"; the inverse was missing and
  the only escape from a bad pin was deleting the song. Pinned lines now carry a marker in `PlayerScreen`
  and the nudge screen offers "Clear pin", one `SongDao.deleteAnchor`, after which the line falls back to
  its computed time. No threshold, nothing measured; it is a missing inverse, not a tuning choice.
- **Known gap, deliberately not closed: anchors re-attach by line INDEX.** Importing a different `.lrc`
  whose lines do not correspond one-to-one leaves every pin on whatever line now holds that index, silently.
  The resolver already drops pins on indexes past the end of a shorter sheet, which is the only part that
  cannot be wrong. Binding a pin to line CONTENT instead (or prompting the user at re-import) is a design
  decision about what a pin is attached to, and is bigger than this wave; it is recorded here rather than
  guessed at. Until it is settled, a user who re-imports a differently-cut sheet must check their pins.


### L46 — Android tap-along: `TapSession.DEBOUNCE_MS` = 250 ms (a judgement, not a measurement)

- **Where:** `android/align/.../TapAlong.kt`. **Gates:** a tap closer than this to the previous accepted tap is
  rejected and consumes no line. Without it, an accidental double-tap times the next line at the same
  instant and every later line is off by one.
- **What it rests on:** nothing measured. It is meant to sit above the gap between the two taps of an
  accidental double-tap (roughly 100-200 ms, from general experience, not from this project) and below
  any real gap between sung lines (lines in this project's songs are seconds apart). If a rapid
  deliberate sequence of short lines is rejected, lower it; if double-taps still get through, raise it.
- **Not a judgement:** a tap earlier than the previous one is rejected outright; a tap after the last line
  is rejected. Both are rules, not tuned numbers.
- **Not handled:** tap latency (finger to player clock). Its sign and size are unknown: tapping to an
  anticipated line start tends to land near zero or slightly early, Bluetooth output delay pushes the
  other way, and both vary by user and audio route. No offset is applied (rule 2: none is measured).
  Taps are a first pass, and the screen says to fine-tune with nudge. Measuring it against the
  `benchmarks/sync` blind human onsets is a follow-up.
- **Rejection observed on screen (once, by a different route):** with the player paused the clock does not
  advance, so consecutive taps arrive with the same position and the "Ignored: too soon after the last tap."
  notice appeared (`07_replace_warning.png`). That shows the rejection path reaches the UI. A genuine fast
  double-tap with a real finger was NOT observed: `adb input tap` pairs are too slow and too
  unreliable to land inside 250 ms. The 250 ms window itself is covered by unit tests only.
- **Reproduce:** `cd android && ./gradlew :align:test --tests '*TapAlongTest*'` (logic only). The window's
  effect on a real finger is untested.
- **What was drawn (emulator-5554, `-no-audio`, 8-line test tone):** taps advance the highlighted line,
  Undo steps back one, Save writes `source = "user"` anchors in ms and leaves `lines` unchanged. Not heard.
- **Reach:** this is the tool for errors beyond nudge's roughly +/-6 s (L45); nothing yet routes the user
  from one to the other.
- **Replacing hand-timed lines is now a confirmation, not a caption (no threshold involved).** The warning
  used to be static text above the TAP/Save row, which a user mid-flow does not read, and one tap then
  replaced hand-nudged pins irreversibly. When a save would replace at least one `source = "user"` pin,
  a dialog names the count and asks ("Replace" / "Keep my timings"). `countReplaced` is an exact count of
  overlapping line indexes; no tolerance or merge window was invented (rule 2 — the right call remains not
  to guess one).

### L47 — Android practice speeds: 0.5x / 0.75x / 1x (a judgement, not a measurement)

- **Where:** `SPEEDS` in `android/app/.../ui/PlayerScreen.kt`. **Gates:** which playback speeds the player offers.
  Nothing else depends on them; speed goes straight to Media3 `setPlaybackSpeed`.
- **What it rests on:** nothing measured. Three coarse steps were chosen so a learner can slow a line down
  without a fiddly slider. No learner has used them and no study backs the values. If people want slower
  or finer control, change the list.
- **Not ours:** pitch preservation at reduced speed is the platform's job (Media3/ExoPlayer defaults).
  Not verified here: the emulator runs `-no-audio`, so nothing about the sound was heard.
- **Repeat range is not a constant:** `repeatRange` has no thresholds; a line loops from its start to the
  next timed line's start (last line: the audio duration), so a line ending on a held note loops through
  the following silence. That is the accepted cost of one timestamp per line.
- **Reproduce:** `cd android && ./gradlew :app:testDebugUnitTest --tests '*RepeatRangeTest*'` (range logic only).
  Loop seamlessness is unverified: the loop is driven by a per-frame poll (about 16 ms granularity), so it can
  overshoot the boundary by up to a frame; whether that is audible is unknown.
- **Loop target is latched at the toggle (known sharp edge, no threshold added):** pressing Repeat picks the
  active line at that instant. Pressed a beat before a line starts, it loops the previous line (seen once on the
  emulator). Resolving that would need a proximity threshold, which rule 2 forbids without a measurement. A single
  tap on the intended line retargets the loop. Following the active line instead cannot work: the position
  crosses into the next line every pass.
- **Unexamined, sub-frame:** the inclusive `position >= range.last` check can let one frame of the next line play
  before the seek back, and the loop does not check for a pending seek. Not judged without audio.

### L48 — the vocal stem decides Japanese alignment: p50 3.69 s with it, 20.21 s without, same song (MEASURED)

- **What:** four real `AutoAlignFlow` runs on PJS corpus medleys (Japanese singing, CC BY-SA 4.0),
  scored against `corpus-onsets` truth with per-line `uncertainty` 0.02 s (phoneme labels, L40).
  Truth is measured, not listened for, so these are accuracy numbers and not a regression signal.
- **The controlled pair** — `pjs-medley-17`, the same audio and the same truth, the stem the only
  variable:

  | run | stem | line 1 error | p50 | worst |
  | --- | --- | --- | --- | --- |
  | default policy | **accepted** | −0.44 s | **3.69 s** | 4.31 s |
  | `--mix` (isolation off) | none | +15.44 s | **20.21 s** | 29.66 s |

  Without the stem all four lines collapsed into a ~9 s window (20.3–29.5 s) while the song spans
  70 s. With it, the opening landed within half a second.
- **The other two runs** (`pjs-medley-07`, 6 lines): default policy had its stem REJECTED by the
  stem-quality guard (`stem pass unverifiable, only 0.00 of 6 lines verified, floor 0.25`) and fell
  back to the raw mix — p50 14.91 s, worst 24.33 s, lines 1–5 packed end-to-end from t=0.00 while
  singing starts at 7.93 s. Re-running it `--mix` gave byte-identical times for lines 1–5, which is
  how we learned the "default" run had already become a mix run.
- **`pjs-medley-05` (103 s audio) TIMED OUT twice** at the harness's 12-minute cap with no output,
  on the default path with the stem accepted. The run that completed only did so because its stem
  was rejected early, short-circuiting the work.
- **What this overturns:** isolation is **load-bearing for accuracy on solo voice**, not waste. An
  earlier reading of this session (and L35's "vocal isolation worsens most lines on clean songs")
  pointed the other way. The decisive switch is the **stem-quality verification**: when it passes
  you get 3.69 s, when it fails you pay the separation cost AND get the bad answer AND may time out.
- **What it does NOT show:** nothing here reaches the ADR-0003 gate. Even the best run is ±4 s
  scattered (not drifting), ~15x outside the 250 ms the gate asks for. And these are SYNTHETIC
  medleys — unrelated sentences separated by 1.5–3.5 s of silence — which is the worst case for a
  line-packing failure and nothing like real J-pop. The gate's real-song half remains unmeasured.
- **A prediction of mine that was falsified, recorded so it is not re-made:** I expected the no-stem
  failure to pin line 1 at t=0 (as medley-07 did). `medley-17` instead collapsed its lines into a
  mid-song window. "No stem" has no single signature, so a fix targeting pin-to-zero would miss
  half the cases.
- **Reproduce:** download PJS ver. 1.1 to `.cache/pjs-src/`, then
  `node experiments/phase0/pjs/buildCorpus.mjs .cache/pjs-src/PJS_corpus_ver1.1 --per 6`,
  `npm run benchmark:sync -- stage-pilot --manifest .cache/pjs/manifest.json` (add `--mix` for the
  no-stem arm), open `/?benchmark=pjs-medley-17`, then `collect` and `report --manifest`.

### L49 — English hand-aligned truth: 13 of 26 line starts within 0.5 s (MEASURED; first truth in this project that is neither ours nor an LRC)

- **What:** `jamendo-lower-loveday-is-it-right`, 26 lines, from JamendoLyrics (Durand, Stoller &
  Ewert, ICASSP 2023) — real accompanied music whose line onsets were **aligned by hand,
  independently of this project**. Converted by `experiments/phase0/jamendo/buildCorpus.mjs`.
- **Result:** 13/26 within 0.5 s (50%), 11/26 within 0.3 s, p50 0.54 s, p90 1.83 s, worst 9.78 s,
  0 missing predictions. Run with vocal isolation on.
- **Why it matters:** CLAUDE.md rule 1 says an LRC is not truth, which left this project with no way
  to measure itself on real accompanied music. This is the first corpus here that is hand-aligned by
  a third party, so it is evidence rather than a regression signal.
- **Why it does NOT certify:** `uncertainty` is declared 0.3 s — the tolerance the alignment
  literature uses when scoring against this data, which is an EVALUATION tolerance and not a
  measurement of annotation precision. Nothing available gives the latter. 0.3 s exceeds the gate's
  0.25 s eligibility ceiling, so these songs score but cannot certify. Choosing a value just under
  0.25 to make them eligible would have been picking a number to pass a gate.
- **Also not Japanese.** It measures the timing machinery, not reading or pairing, so it cannot
  stand in for the gate's real-J-pop half.
- **Reproduce:** fetch the dataset's `annotations/lines/*.csv` and `subsets/en/mp3/*` from
  HuggingFace (`jamendolyrics/jamendolyrics`), then
  `node experiments/phase0/jamendo/buildCorpus.mjs .cache/jamendolyrics-src --uncertainty 0.3`.
  Per-song licences are in `JamendoLyrics.csv`; audio stays local and is never committed.

### L50 — the PJS corpus yields 100/100 phoneme-label onsets (0.02 s), and the committed truth is hash-only

- **What:** PJS ver. 1.1 (Koguchi & Takamichi, arXiv:2006.02959, CC BY-SA 4.0 — commercial use
  permitted) downloaded and built into 17 medleys. **All 100 source songs produced a phoneme-label
  onset**, i.e. the 0.02 s path of L40, not the 0.05 s energy fallback.
- **Gates:** this clears the ADR-0003 gate's `corpus-onsets` volume requirement (≥10 medleys,
  ≥60 lines) in one build: 17 medleys, 100 lines.
- **What is committed:** `experiments/phase0/pjs/annotations/*.json` — 17 files, 100 lines, every
  line a `textHash` with no `text` field, verified. Audio, lyric sheets, the synthetic LRC priors
  and the PJS manifest stay in `.cache/pjs/` and are never committed (ADR-0004, rule 6).
  `node scripts/corpus-ci.mjs` validates them and now reports a real count instead of "none built".
- **Still missing for the gate:** the `≥3 accompanied` medleys, which need an openly licensed backing
  track for `--bed` and two builder runs into separate output directories; and the real-J-pop half,
  which needs blind human onsets on the pre-registered stratified sample. Neither is blocked by
  anything here.
- **Download note:** the archive is a single Google Drive link (275,179,158 bytes) and no script
  fetches it. This environment truncates any single download at 10 MiB, so it was reassembled from
  8 MiB ranged requests and verified byte-exact against the server's `content-length` plus
  `unzip -t` before use.

### L51 — Android LRCLIB client: timeouts, pacing and backoff (service guidance, not measurements)

- **Where:** `android/prepare/.../RetryPolicy.kt`. **Gates:** `CONNECT_TIMEOUT_MS` = 10 000 and
  `READ_TIMEOUT_MS` = 20 000 (how long a request may stall before it is an offline failure),
  `MAX_ATTEMPTS` = 3 (attempts per request, so at most two retries), `BASE_BACKOFF_MS` = 500 and
  `MAX_BACKOFF_MS` = 30 000 (the wait when the server gave no `Retry-After`, doubling per attempt, and
  the ceiling on any wait), `PACING_DELAY_MS` = 300 (the pause between consecutive requests), and the
  jitter added to every wait, `Random.nextLong(0, 250)` in `Lrclib.kt` (a 0–250 ms spread so repeated
  waits do not land in lockstep). The jitter range is **unmeasured**: a round number, not observed
  behaviour, and it gates every wait this client takes.
- **Where two of them come from:** LRCLIB's published documentation, read 2026-11-19 at
  `https://lrclib.net/docs.txt`. It says to "send requests sequentially by waiting for each one to finish
  before starting the next" and to "add a short delay between requests (200–500 ms)", which is where
  `PACING_DELAY_MS` sits (the lower half of that range), and "Your client **must** honor Retry-After", which is
  why a given `Retry-After` is waited out exactly (plus caller-supplied jitter). `MAX_BACKOFF_MS` caps only
  a backoff this client computed itself, never a wait the server asked for: a `Retry-After` above it is not
  shortened, the request is not retried, and the caller reports "rate limited". This client has no API key,
  so its only identity is its IP address, and retrying early against an explicit instruction risks a longer
  ban that would cost the user every later lookup. This is guidance from the service, not something
  measured here.
- **The timeouts are a guess.** Nobody on this project has observed LRCLIB's real latency from a phone, on
  mobile data or on a slow link. 10 s to connect and 20 s to read are round numbers that sit well above
  what a healthy small JSON endpoint should need; they may be too short on a bad connection or too
  long for a user watching a spinner. `MAX_ATTEMPTS`, `BASE_BACKOFF_MS` and `MAX_BACKOFF_MS` are equally
  unmeasured: common retry shapes, not tuned against this service's failure behaviour.
- **Deliberately absent:** this client contains **no title/artist similarity threshold and no acceptance
  cut-off**. The server's +-2 s duration rule decides rung 1 (`/api/get`), and the user decides everything
  else. The predecessor PWA's scoring machinery (`shouldAcceptEarly`, cut-offs at 0.85/0.92/0.94 and a
  70-request fan-out) was deliberately not carried over: none of it was ever measured.
- **How the app reports a rate limit (2026-11-20):** `prepareState` has its own `"rate-limited"` value
  and `Readiness.RATE_LIMITED` its own text ("LRCLIB asked us to wait"), and that state is the one state
  that is offered **no** retry button, for the ban reason above. It had been reported as "Couldn't reach
  LRCLIB" with a retry — false, since LRCLIB was reached, and the retry was exactly the risk recorded here.
- **Reproduce:** `cd android && ./gradlew :prepare:testDebugUnitTest --tests '*RetryPolicyTest*'` covers the
  policy logic only. The transport itself is covered by `UrlConnectionHttpTest` (added in `cc93836`): three
  tests against a loopback `ServerSocket` — that the User-Agent and Accept headers arrive, that a 429's
  error-stream body, content type and `Retry-After` come back, and that a non-integer `Retry-After` is null.
  Nothing here was run against the live service.

### L52 — Android tokeniser: Kuromoji IPADIC first-call cost (JVM and arm64 emulator; no budget set)

- **What:** `tokenize` in `android/japanese/src/main/kotlin/.../Tokenizer.kt` wraps
  `com.atilika.kuromoji:kuromoji-ipadic:0.9.0` (Apache-2.0, owner-approved). IPADIC, not UniDic: the
  part-of-speech tags that gloss and role behaviour will be tuned against are IPADIC's. The dictionary
  is built lazily (`Ja.tokenizer`), so the first call pays for the load.
- **Measured on the JVM (2026-11-23)**, a unit test on OpenJDK 17.0.16 on the macOS development
  machine, one run: first `tokenize("今日は雨")` **377 ms**, second call **0.75 ms**, heap delta
  of about **35 MB** (a `Runtime` heap delta, `System.gc()` before and after).
- **Measured on an emulator (2026-11-23)**, `TokenizerLoadTest` (instrumented, one run): **API 35,
  `sdk_gphone64_arm64`, arm64-v8a**, an arm64 emulator on Apple silicon. First call **483.48 ms**,
  second **1.89 ms**, heap delta **57.4 MB**. This exercises the real code path (ART, dictionary
  loaded from inside the APK) that the JVM figure does not: it is a number for a different thing, not a
  slower version of the JVM's 377 ms. Against the JVM figures the first call is about 28% slower and
  the heap delta about 64% larger.
- **What the emulator figure is and is not:** the time is **optimistic**: a fast host CPU, host-backed
  memory and host SSD, where the first call pays to load the dictionary from storage, so a real
  mid-range 2023 phone will be slower. It is API 35, the friendliest version, not the spec's "current
  minus two" minimum. The heap figure is a crude heap delta measured the same way as the JVM one: an
  estimate, not an RSS reading, and not a resident-set size. Whether the 483 ms was a **cold process
  is unknown**: `TokenizerLoadTest` does not guarantee a fresh process. **Nobody has measured a real phone.**
- **No budget is set.** This entry gates nothing. Whether tokenisation runs at preparation time or on
  demand is **still open**; it now has a number to reason from, not a guess. `Ja.tokenizer` is a lazy
  singleton, so what it allocates stays reachable for as long as anything holds it, and **a 57 MB heap
  delta against the spec's 4 GB minimum target is the figure that would decide it.** Tasks 5 and 7 settle it, with more
  evidence than this.
- **Reproduce:** the emulator figures: `cd android && ./gradlew :japanese:connectedDebugAndroidTest` (`TokenizerLoadTest`, logcat tag `TokenizerLoad`). The JVM figures came from a throwaway unit test (not committed) timing the first and
  second `tokenize` calls with `System.nanoTime` and diffing `Runtime.totalMemory() - freeMemory()`
  across a first call. On a device, time `Ja.tokenizer` first use from a cold process.
- **Segmentation vs the audit corpus (a FORECAST, not yet measured by the audit):** `analyze` is
  still a stub, so the audit has not run against the tokeniser. A throwaway probe (not committed)
  tokenised every corpus sentence and compared surfaces. It predicts 4 of the 99 corpus words will
  become `unmatched` once `analyze` uses `tokenize`, because Kuromoji IPADIC segments them differently:
  一人 -> 一 / 人 / で; 二人 -> 二 / 人 / で; 一日中 -> 一 / 日 / 中; 後 -> 後で (one token). The other 95
  surfaces matched. Check it by tokenising those sentences, or by reading the audit's `unmatched` once
  `analyze` lands. The corpus was not adjusted to the tokeniser.

### L53 — Android word senses: the understanding audit's first real-analyzer counts (the CI bar, 89 of 99)

- **What:** `Analyzer.analyze` (`android/japanese/src/main/kotlin/.../Analyze.kt`) replaced Task 1's
  stub, so the understanding audit now scores the product: tokenise (Kuromoji IPADIC) → `rubyFor`
  → the dictionary → `selectSenses`. The number that gates CI is `right` in
  `android/japanese/src/test/resources/audit-baseline.json`, which the ratchet test requires to be
  matched exactly in both directions.
- **Measured 2026-11-23**, the 46-sentence / 99-word corpus, one run: **right 89, wrongReading 3,
  wrongSense 2, blank 1, unmatched 4, unmarkedAlternates 5** (was right 0, unmatched 99,
  unmarkedAlternates 35 against the stub). One verdict per word, in the order unmatched, blank,
  wrongReading, wrongSense, right — so `wrongSense = 2` understates: a word wrong in both reading
  and sense is counted once, as `wrongReading`.
- **What 89 is and is not.** Every corpus entry is `"kind": "unverified"` (owner review pending), so
  `certified` is all zeros and **nothing here certifies**: 89 is a number over expectations one model
  wrote, not over hand-labelled truth. The sense test is a standalone-word match inside a gloss, not
  a meaning match, so `right` is an upper bound. The dictionary rows come from the committed
  `public/jmdict-popover.json` read directly by the test (`CorpusDictionary`), applying the same
  conversion rules as `scripts/build-japanese-db.mjs`; Room is not in the loop, so this measures
  sense selection, not the shipped table's SQL.
- **The 10 still wrong, by cause, none of them a selection defect:** IPADIC's chosen reading
  (人気 → にんき where the line means ひとけ; 夜 → よる where the line means よ; 金 → きむ, a
  person-name reading); IPADIC segmentation (一人 → 一/人, 二人 → 二/人, 一日中 → 一/日/中,
  後 → 後で — **exactly the 4 L52 forecast, confirmed**); the dictionary's own content (明ける has
  only "to open", 日/ひ only "day; days", 田中 is absent — the popover file carries no proper names).
- **Reproduce:** `cd android && ./gradlew :japanese:testDebugUnitTest --tests '*UnderstandingAuditTest*'`.
  The failure message prints every count. Per-word verdicts came from a throwaway probe (not
  committed) that re-applied the audit's verdict order and printed surface, reading and glosses.

**Review follow-up (2026-11-23).** Three things the task's review found, all now fixed or
measured rather than described:

- **The duplicated conversion is now pinned.** `right` only means "accuracy over the dictionary
  the app ships" while the Kotlin test reader converts `jmdict-popover.json` the way
  `scripts/build-japanese-db.mjs` does, and nothing compared the two: a changed drop rule would
  have moved the shipped table and left `right` untouched, so the audit would have gone on
  reporting a number for data the device no longer had. `scripts/build-audit-digest.mjs` now
  writes a SHA-256 over the canonical rows for the corpus's 94 declared surfaces (196 rows, 75
  surfaces found) and `AuditDictionaryDigestTest` reproduces it. Proven to fail both on a
  corrupted digest and on a real rule divergence (splitting glosses on `,` instead of `;`).
  Adding it found **two rules the Kotlin side was missing**: the separator refusal, and mapping an
  empty part of speech to null. Neither changes a row in today's data — 0 of 331,316 entries
  contain the separator and 0 have an empty `pos` — which is precisely why nothing had caught
  them. The digest therefore pins agreement *on today's data*: a rule difference with no effect on
  these rows would still pass.
- **The audit's inputs are now in the Android CI path filter.** The ratchet reads
  `public/jmdict-popover.json`, outside `android/**`, so a PWA-side data edit moved an Android
  test without running the Android job and the break would have surfaced on an unrelated later
  PR. `.github/workflows/android.yml` now also watches the two popover/readings files and the two
  scripts.
- **The "reading beats part of speech" fallback is measured, not hedged.** When no entry matches
  the token's reading the filter stands aside rather than returning nothing, which can show a
  sense from another reading. Over the corpus: **173** words' senses sit at their ruby's reading,
  **31** are glossed through their dictionary form (correct and expected — な is the copula だ's
  attributive form, and "be; is" is だ's gloss), and the fallback fires **once**. Asserted in
  `every analyzed word's senses come from entries read the way its ruby says`.

**A test that was replaced rather than kept.** `the WordInfo's ruby and its senses describe the
same reading` asserted `rubyFor(w.token, mode, alternates) == w.ruby`, which `Analyzer` satisfies
by calling `rubyFor` — it restated the implementation — while its sense half called `selectSenses`
directly against a two-row fake, so nothing ever tied a real `WordInfo`'s ruby to its senses. Both
halves passed and neither tested the contract. Its replacement runs the real `Analyzer` over the
real dictionary. **My first formulation of the replacement was itself wrong**: requiring every
word's senses to sit at its ruby's reading fails on な, because an inflected word is glossed
through its dictionary form, whose reading differs by construction. The code was right and the
contract was wrong.

### L54 — Android furigana: what a line costs before it can be drawn (emulator; no budget set)

- **What:** Task 7 draws furigana by calling `Analyzer.analyze` per line. Two one-off costs stand
  between opening a song and the first ruby appearing, and neither had been measured:
  `readingAlternates(Context)` (Task 5's one untested line — it parses the 733 kB
  `reading-alternates.json` asset with the hand-written parser in `ReadingAlternates.kt`), and
  Kuromoji's first `tokenize`, which L52 measured on its own.
- **Measured on an emulator (2026-11-23)**, API 35 `sdk_gphone64_arm64` on Apple silicon, from the
  running debug app, three cold starts: the alternates parse took **1443 ms, 699 ms and 958 ms**
  for **13 758 surfaces**. It is logged by `UtasyncApplication` (`Log.i("Utasync", "reading
  alternates: … ms")`), so it can be re-read at any time with
  `adb logcat -d | grep "reading alternates"`. **The spread is as interesting as the figure**: the
  same work on the same device varied by 2x between runs, so treat ~1 s as the order of magnitude,
  not a measurement of the parser.
- **Kuromoji under contention costs more than L52's figure.** Five lines are analysed at once (one
  per visible row), so four `DefaultDispatcher` workers queue on `Ja.tokenizer`'s lazy init:
  logcat reports `Long monitor contention … SynchronizedLazyImpl.getValue() for 945 ms` and
  `1.440 s` on separate runs, against L52's 483 ms for a single first call. The two costs are
  **sequential** (the analyzer cannot be built before the asset is parsed), so the wall clock from
  opening a song to the first furigana is about **2 s** on this emulator, and a real phone will be
  slower. Both are off the main thread; the lyric lines are on screen as plain text throughout
  (screenshotted), and nothing blocks a frame.
- **No budget is set, and nothing here gates behaviour.** `MAX_CACHED_LINES = 64` in
  `LineWords.kt` bounds how many analysed lines are kept; it is a constructor parameter, chosen as
  comfortably more than a screenful so scrolling back never re-analyses, and no memory figure was
  measured for it. `RUBY_SCALE = 0.5f` is the conventional ruby-to-base font ratio, a typographic
  convention rather than a measurement, and is a parameter of `RubyText` for the same reason.
  `nominalWidthSp`'s em constants lay nothing out on screen — `RubyText` measures with Compose's
  own `TextMeasurer` — and exist only so `rubyRuns` has a default for tests and previews.
- **What this suggests and does not prove:** the ~1 s parse is the cheaper of the two to remove —
  the asset could be converted into the Room seed at build time (`scripts/build-japanese-db.mjs`
  already writes it) and read by key instead of parsed into a 13 758-entry map. That would also
  drop whatever the map costs in heap, which **nobody has measured**. Not done here: it changes
  Task 4's data shape, and this task is UI.
- **Reproduce:** install the debug APK, `adb logcat -c`, open a song with Japanese lines, then
  `adb logcat -d | grep -E "reading alternates|SynchronizedLazy"`.

### L55 — the furigana ambiguity mark is wrong 18 times in 99, and nothing was measuring it (MEASURED)

- **What:** spec §4.2's anti-goal is "furigana that asserts a reading it cannot know", so a word
  whose surface takes more than one reading is marked. The understanding audit has counted
  `unmarkedAlternates` — a reading shown as certain when the corpus says it is not — since the
  audit existed. **It had no counter for the opposite error**, and that is the one that bites: Task
  7 put the mark on a real screen and it fired on roughly half the words (7 of 15 readings on the
  implementer's sample lines; 空's popover lists six alternates). A mark on half a line is not a
  warning, it is wallpaper, and §4.2 is not served by it.
- **The instrument, added 2026-11-24:** `AuditCounts.overmarkedAlternates` — the corpus lists no
  alternates for a word but the ruby carries some. Measured on the 99-word corpus with everything
  else unchanged:

  | | count | of 99 |
  | --- | --- | --- |
  | `overmarkedAlternates` (marked, should not be) | **18** | 18% |
  | `unmarkedAlternates` (not marked, should be) | 5 | 5% |
  | `right` (reading and sense both correct) | 89 | 90% |

- **The two numbers pull in opposite directions and mean nothing alone.** Suppressing the mark
  everywhere drives `overmarkedAlternates` to 0 and `unmarkedAlternates` to its ceiling; marking
  everything does the reverse. Any fix has to move one without giving back the other, which is why
  the counter had to exist before a fix could be attempted.
- **A proposed fix that this measurement refutes.** Task 7's implementer suggested marking only
  where a *common* rival reading exists, since the readings asset carries a common/uncommon split
  that `rubyFor` discards by unioning both sides. Checked against the shipped asset: only **472 of
  13,758 surfaces (3.4%)** have more than one common reading, and of the seven words observed
  marked, four would clear (明白 めいはく|あからさま, 答え こたえ|いらえ, 声 こえ|しょう, 強い つよい|こわい)
  while **three would not** — 空 (から, そら), 風 (ふり, かぜ, ふう) and 街 (がい, まち) all carry
  several *common* readings. 風/ふう and 街/がい are on'yomi that are common **in compounds** and
  never apply to a standalone token, and a common/uncommon split cannot express that. The union is
  also deliberate and documented (彼 あれ/かれ, both common), so the split is not a
  primary-versus-alternate signal. The filter would remove about half the false marks and read as
  a fix.
- **What a real fix needs:** a signal for "could the tokenizer plausibly have read this token that
  way here", not "does the dictionary list this reading". Candidates, none yet measured: whether
  the rival reading has a standalone dictionary entry rather than only a suffix or counter sense;
  JMdict's own frequency or priority tags; agreement between Kuromoji's chosen reading and the
  dictionary's first. Each is a measurable hypothesis against the two counters above and belongs
  in a spike with its gate written first (CLAUDE.md rule 3).
- **Caveat on the instrument itself:** every corpus entry is `"kind": "unverified"`, so
  `overmarkedAlternates` measures agreement with an unverified expectation, not with truth. The
  owner's verification of the corpus is still outstanding and it bounds what this number means.
  The 18 and the implementer's ~47% are different material, and neither is a real song.
- **Reproduce:** `cd android && ./gradlew :japanese:testDebugUnitTest`; the counts are in
  `audit-baseline.json` and `renderBaseline` prints them on a mismatch.

### L56 — no signal separates the false ambiguity marks from the true ones (MEASURED, NO-GO)

- **What:** L55 left three candidate signals for the furigana ambiguity mark and said each belonged
  in a spike with its gate written first. Five were pre-registered and run:
  `experiments/ambiguity-mark/2026-11-24-mark-signal.md`. The gate was `overmarkedAlternates` ≤ 9
  **and** `unmarkedAlternates` ≤ 5 **and** `right` == 89.
- **Result: every arm NO-GO.** Baseline 18 / 5 / 89. Common-readings-only 5 / 17; rival-is-a-
  standalone-word 17 / 7; rival-is-not-the-same-word 16 / 9; tokenizer-took-the-first-entry 8 / 27;
  the last two together 15 / 12. `right` never moved.
- **The sharp number.** 48 words are marked, 30 rightly and 18 wrongly, so deleting marks at random
  costs 1.67 true marks per false one removed. Measured: common-only 0.92, standalone-word 2.0,
  same-word 2.0, first-entry 2.2, the conjunction 2.33. **Only the common/uncommon split beats
  chance** (by about 1.8×), and it still costs nearly one true mark per false one. A rival's
  part-of-speech class, its gloss agreement with the shown reading, and its position in the
  dictionary's entry list carry **no usable signal**.
- **JMdict frequency and priority tags are not available**, so that candidate of L55's three was
  never testable: `public/jmdict-popover.json` carries `r`, `pos` and `g` only, and
  `public/jmdict-readings.json` carries the same common/uncommon split arm A tests.
- **Two by-products, both worth fixing before anyone tunes this again.** `unmarkedAlternates`
  conflates "not marked" with "not matched": 3 of the 5 (一人, 二人, 後) are IPADIC segmentation
  disagreements where no word came back at all, so genuine missing marks number **2**. And 7 of the
  18 false marks name the word's **own** reading as its rival — 降っ shown ふっ, marked because 降る
  is read ふる — because the shown reading is filtered by string equality, which cannot match a
  dictionary-form reading. The popover shows that list to the reader, so it is wrong content; it is
  not a fix for the mark's count (降っ still has くだる), and it needs no signal.
- **Why the thread stops here.** Precision 62.5%, recall 86%, and several of the 18 are arguably
  correct marks the corpus calls wrong (時 does read とき, 水 does read すい) while every corpus
  entry is `"kind": "unverified"`. The binding constraint is the expectation, not the predicate:
  the owner's verification of the 35 alternate lists is on the critical path.
- **Reproduce:** the harness is not in `android/` — NO-GO means nothing enters it (rule 3) — but a
  measurement has to be reproducible, so it is kept as text at
  `experiments/ambiguity-mark/MarkSignalSpike.kt.txt`, with the copy-in command in its header. The
  baseline it reproduces is `cd android && ./gradlew :japanese:testDebugUnitTest`.

## L57 — a word no longer names its own reading as a rival (MEASURED, FIXED)

2026-11-25, `feat/android-understanding`.

The content defect L56 found as a by-product. Alternates reached through the base form are
dictionary-form readings (いく, ゆく for 行く) while the shown reading is the surface's (いっ), so
the equality filter in `rubyFor` could never remove the word's **own** reading, and the popover
printed "also read いく" over a word already read いく-inflected.

- **Measured, over the 46-sentence corpus with the shipped alternates asset:** **7 words before, 0
  after** — 降っ (ふる), 寒かっ (さむい), 言っ (いう), 行か (いく), 行っ (いく) and 来 twice (くる, under
  both こ and き).
- **No count moved.** All eight audit counters are byte-identical before and after (99 words, right
  89, wrongReading 3, wrongSense 2, blank 1, unmatched 4, unmarkedAlternates 5,
  overmarkedAlternates 18), which is what L56 predicted: 降っ still has くだる, so no mark is
  cleared. The fix changes what a mark *says*, not how many there are. A fix for the count still
  has no signal behind it (L56).
- **No threshold.** `rubyFor` gained a required `baseReading` lookup and drops the one reading it
  returns; nothing numeric gates it.
- **Not applied to the surface level, deliberately.** There the key is the surface itself, so
  "drop the key's own reading" would delete a genuine rival from every word shown in its less
  common reading — 時 as じ would lose とき. A test pins that case.
- **Reproduce:** `cd android && ./gradlew --rerun-tasks :japanese:testDebugUnitTest`. The guard is
  `ReadingsTest."no word lists the reading of its own dictionary form as an alternate"`, which
  walks the corpus through the real analyzer and names each offender; it failed with all 7 before
  the fix.

## L58 — the understanding gate's numbers, over an unverified corpus (MEASURED, NO BAR SET)

2026-11-25, `feat/android-understanding`, Task 8. The release gate of spec §7a.2, run on the real
`Analyzer` over the real dictionary rows and the shipped alternates asset (not a stub, not a
fixture of the analyzer's own output).

| count | value | what it means |
| --- | --- | --- |
| `words` | 99 | the corpus's own count, walked from the corpus, not the analyzer |
| `right` | 89 | reading and at least one expected sense both matched |
| `wrongReading` | 3 | |
| `wrongSense` | 2 | understated: a word wrong in both counts only as `wrongReading` |
| `blank` | 1 | matched, no senses — and a blank hides a reading error |
| `unmatched` | 4 | no returned word had that surface: IPADIC segmentation, not meaning |
| `unmarkedAlternates` | 5 | of which **3 are `unmatched` words**, so genuine missing marks are 2 (L56) |
| `overmarkedAlternates` | 18 | marked where the corpus says there is nothing to mark; no signal separates them (L56) |

**The corpus: 46 sentences, 99 words, all 46 `"kind": "unverified"`. Hand-labelled: zero.** So the
gate's certified count is **0 of 99**, by design — `canCertify` scores an unverified entry and
never lets it certify. Read `right = 89` as an upper bound on an expectation nobody has checked,
not as 90% accuracy: 35 of the 99 words carry alternate lists, and Task 4's cross-check already
found 21 of those incomplete and 3 naming alternates the inventory lacks.

**No passing bar is set, and this entry does not invent one** (CLAUDE.md rule 2). The owner reads
these numbers and decides. The one thing that would move all of them at once is verifying the
corpus; until then a change that raises `right` cannot be told from one fitted to a wrong
expectation.

**Reproduce:** `cd android && ./gradlew --rerun-tasks :japanese:testDebugUnitTest`. The counts are
committed in `japanese/src/test/resources/audit-baseline.json`, and `right` is a two-sided ratchet:
a fall is a regression, a rise must be recorded by editing that file.
### L60 — arm C (CTC forced alignment over the known lyrics) FAILS its gate on the tail, with p50 0.056 s (MEASURED)

- **What:** the first run of phase 0 arm C, which `experiments/phase0/README.md` had listed as
  `not run` since the corpus was built. Gate and the split it froze were pre-registered before the
  first run in `experiments/phase0/spikes/2026-11-23-arm-c-ctc-forced-alignment.md`; the arm was
  frozen at commit `afc620c` and the evaluation split scored once.
- **Verdict: FAIL.** Clause 2 (p90 ≤ 2.5 s) not met.

  | Split | Lines | p50 | p90 | worst | ≤250 ms | missing |
  | --- | --- | --- | --- | --- | --- | --- |
  | development (medleys 01–06) | 36 | 0.100 s | 1.012 s | 5.815 s | 26/36 | 0 |
  | evaluation (medleys 07–17) | 64 | **0.056 s** | **4.691 s** | 12.861 s | **54/64 (84%)** | 0 |

- **What it nonetheless establishes:** p50 0.056 s against arm A's 3.69 s on the same PJS material
  (L48) is a factor of ~66, and 84% of lines within 250 ms is a point short of what ADR-0003's
  product gate asks. ADR-0003's premise — that known-text alignment is the right frame — is
  supported, and the corollary is that **this project's measured error has been dominated by
  transcription, not timing**. Arm C never transcribes: it is given the words and only places them.
- **Why it failed, and it is narrow:** not a cascade. Every failing line sits between neighbours
  accurate to 0.0–0.1 s. One or two **leading tokens latch early into the preceding silence while
  every later token of the same line is correct** — medley-14 line 1: truth 22.50, tokens
  `[13.50, 22.92, 23.16, …]`; medley-11 line 1: truth 35.09, tokens `[22.28, 22.48, 35.50, …]`.
  6 of 7 evaluation failures are early, by 5.5–12.9 s. Kana length does not separate failing lines
  from good ones (46.9 vs 47.6 mean).
- **A falsified guess of mine, recorded so it is not re-made:** I expected the detector to be "the
  gap between token 1 and token 2 is large". The development split refutes it — medley-05 line 2
  latched **two** tokens early together (`[23.76, 23.88, 29.68, …]`), so that gap is a normal
  0.12 s. Any detector must use the largest gap among a line's leading tokens, not the first gap.
- **Not every failure fits the signature:** medley-05 line 4 is 2.00 s *late* with no leading-gap
  pattern (`[72.50, 72.62, 72.82, …]`, truth 70.50). A read-out fix would not address it.
- **What it does NOT license:** nothing ships. The model (`juujika/wav2vec2-japanese-hiragana-onnx`)
  **states no licence**, and MMS is CC-BY-NC, so arm C was and remains a ceiling, exactly as the
  phase 0 README always described it. The only Apache-2.0 candidate
  (`facebook/wav2vec2-xlsr-53-espeak-cv-ft`) is torch-only; converting it is a new dependency and
  an "ask first" under CLAUDE.md rule 5.
- **The evaluation split is now contaminated for a read-out fix.** Diagnosing the failure meant
  looking at the seven failing eval lines. A variant tuned against them and scored on medleys
  07–17 would be tuned on its own test set. A follow-up must use untouched material
  (`.cache/jamendo`, or medleys rebuilt at a different `--per`).
- **Also measured:** 0.3–0.7× realtime on CPU, fp32, no GPU — cheaper than the Whisper arms it
  beats on p50.
- **Reproduce:** `node experiments/phase0/armCChecks.mjs` (14 checks on posteriors whose answer is
  known by construction), then `node experiments/phase0/armC.mjs --split development` and
  `--split evaluation`. Needs `.cache/pjs` built per the phase 0 README and network for the model
  on first run. Prints line indices, times and kana lengths only, never lyric text.

### L61 — a gap-anchored line-start read-out removes arm C's whole tail: worst 12.19 s → 1.59 s, 6 lines fixed, 0 harmed (MEASURED)

- **What:** the follow-up to L60's failure. Arm C read a line's start off its FIRST token, which
  L60 measured as the least reliable token in the line. The variant instead discards leading tokens
  separated from the line's body by a gap far larger than the line's own token rate. It is a pure
  function of the times the aligner already returned — **no truth, no audio, no model** — in
  `experiments/phase0/lineStart.mjs`. Gate pre-registered before the first run in
  `experiments/phase0/spikes/2026-11-23-arm-c-line-start-readout.md`, frozen at `850ed2e`.
- **Verdict: PASS**, on 25 freshly regrouped medleys (`--per 4`, never aligned before), 100 lines.
  Baseline and variant are two read-outs of the SAME alignment, so the pair is exact.

  | read-out | p50 | p90 | worst | mean | ≤250 ms | ≤2 s |
  | --- | --- | --- | --- | --- | --- | --- |
  | first token (baseline) | 0.072 s | 0.857 s | 12.186 s | 0.690 s | 82/100 | 94/100 |
  | **gap-anchored** | **0.067 s** | **0.357 s** | **1.588 s** | **0.152 s** | **85/100** | **100/100** |

- **The paired result, which is what carries it:** 6 of 100 lines moved, **all 6 improved, none
  got worse**; lines over 2 s went 6 → 0; the worst line went 12.19 s → 0.39 s.
- **Thresholds (CLAUDE.md rule 2), measured on canonical medleys 01–06 only:** `ABS_MIN` 3.0 s,
  `K` 3, `RATIO` 4. My first guesses (`ABS_MIN` 0.75 s, `K` 5) fixed the one development latch and
  **broke two lines that were already right** — medley-04 line 2 (0.01 s → 2.66 s) and medley-06
  line 4 (0.09 s → 2.15 s) — whose leading tokens are separated by a 1.82 s and a 0.78 s breath.
  Development separates the populations cleanly: benign within-line pauses up to **1.82 s**, the
  latch at **5.80 s**. 3.0 s sits between them with ~1.6× margin below and ~1.9× above. Reproduce
  by running `--split development` with the constants changed; both regressions are pinned as
  checks in `lineStartChecks.mjs` that must NOT fire.
- **A flaw in my own gate, recorded so the next one is better:** clause 1 (p90 ≤ 2.5 s) **did not
  discriminate**. The baseline's p90 on this material is 0.857 s, so the clause would have passed
  unmodified arm C too. I calibrated 2.5 s against L60's evaluation p90 of 4.691 s without noticing
  that `--per 4` puts four lines in a medley: 6 bad lines in 100 is the 94th percentile, invisible
  to a p90. Calibrate a gate against the material it will be scored on.
- **A second design error, found on a synthetic edge case:** estimating the line's rate from ALL its
  gaps makes the test eat itself — a two-token line has one gap, so that gap IS the median,
  `RATIO × m` is enormous, and a 25 s leap between a line's only two tokens reads as normal. The
  rate is now taken from the body, past the window being judged; with no body, only the floor.
- **The flag is free and, here, exact:** 6 lines flagged, all 6 with a baseline error over 2 s, zero
  false alarms, and no line over 2 s unflagged. Reported, not gated — 100 lines cannot support a
  precision claim, and a detector measured against one development latch should be expected to
  flatter itself here.
- **Against ADR-0003's shape** (reported only; PJS medleys are not the gate's material): **85/100
  within 250 ms**, which meets the ≥85% clause exactly, but **3 unflagged lines over 1 s** where
  ADR-0003 asks for none (1.14 s, 1.10 s, 1.59 s). That is now the obstacle, and it is a different
  one: the latch was detectable from the token times alone; these are not.
- **What it does NOT change:** arm C's own gate stays FAILED (L60) — this variant was not scored on
  the contaminated medleys 07–17 and cannot re-pass it. Nothing ships: the model states no licence.
  The material is a re-roll of the same 100 PJS recordings, not an independent corpus.
- **Also fixed, because this spike needed it:** `buildCorpus.mjs` gains `--ann-dir` and `--tag`.
  Medley ids are positional, so a `--per 4` run would have **silently overwritten the 17 committed
  truth annotations** the canonical corpus is scored against. The README documented only the
  orphans such a run leaves behind. Verified: the committed annotations are byte-identical after
  the rebuild.
- **Reproduce:** `node experiments/phase0/lineStartChecks.mjs`, then build the fresh material with
  `--per 4 --tag per4 --out .cache/pjs-per4 --ann-dir .cache/pjs-per4/annotations` and score it with
  `node experiments/phase0/armC.mjs --all --manifest .cache/pjs-per4/manifest.json`.

### L62 — arm D fails the corpus-onsets column, and the same failure is visible on real songs (MEASURED)

- **Date:** 2026-11-25. **Instruments:** `experiments/phase0/score.mjs` (the pre-registered gate)
  and `experiments/phase0/lrcScreen.mjs` (a screen, not a gate). Runs in `.cache/phase0/runs`
  (local: they contain lyric text).
- **Id note:** parked at L62. L43–L58 are claimed by open branches; ids are assigned at merge.
  L60/L61 are the Arm C entries, which are now above rather than on a branch — that branch was
  archived as the tag `archive/experiment/phase0-arm-c` on 2026-12-01 and deleted.

**1. The corpus-onsets column of the ADR-0003 gate: NOT MET.** 25 PJS medleys at `--per 4`
(`.cache/pjs-per4`), already carrying `corpus-onsets` annotations (adjudicated, blind,
uncertainty 0.02 s), 100 scored lines. Arm D run as `D@lrc` against the builder's planted prior.

| clause | required | observed |
| --- | --- | --- |
| certifying songs | ≥ 10 | 25 |
| scored lines, pooled | ≥ 60 | 100 |
| starts within 0.25 s | ≥ 85% | **41%** |
| unflagged lines over 1 s | 0 | **20** |
| flagged lines (exempt) | reported | 79 of 100 |
| worst scored line | reported | 10.40 s |
| D p90 below arm B | every song | **1 of 25** |
| D p90 below arm A | every song | not evaluated (no arm A run on any medley) |

**The mechanism, split by whether D decided anything:**

| | n | p50 | p90 | within 0.25 s |
| --- | --- | --- | --- | --- |
| pinned (fell back to the planted prior, L38) | 79 | 0.25 s | 0.52 s | 51% |
| D chose its own start | 21 | **7.13 s** | 9.62 s | **5%** |
| the planted prior alone (arm B) | 100 | 0.26 s | 0.57 s | 48% |

So the 41% is carried entirely by the fallback — those lines *are* the prior — and every line D
decided for itself was seconds out. Arms A and the accompanied medleys are missing, but clauses 1
and 2 fail without them.

**2. The same failure on real songs, screened against their catalogue LRCs.** `lrcScreen.mjs
--shipped`, 221 lines over the five songs with LRC priors, each song centred on its own median
signed shift so a version or edit offset cannot count as error:

| song | lines | centred p50 | centred p90 | worst | >1 s | of those flagged | >2 s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| guitar-loneliness | 36 | 0.32 s | 2.07 s | 10.35 s | 12 | 0 | 4 |
| recollect | 47 | 0.26 s | 1.90 s | 13.43 s | 11 | 0 | 4 |
| stranger-than-heaven | 59 | 0.34 s | 1.04 s | 3.46 s | 6 | 0 | 4 |
| veil | 48 | 0.14 s | 0.82 s | 12.94 s | 4 | 0 | 3 |
| going-my-way | 31 | 0.11 s | 0.51 s | 10.30 s | 2 | 0 | 1 |

**35 of 221 lines (16%) over a second, 16 over two seconds, none of them flagged.** The repeated
-chorus alibi was checked rather than assumed: on guitar-loneliness, whose LRC is version-**exact**
(229.0 s against 228.98 s of audio), lines 7/18/29/34 are 2.4/10.4/2.1/9.2 s out and **none is
repeated text**; on veil, the corpus's cleanest LRC at −0.02 s residual, lines 4/19/38 are
12.2/12.9/3.2 s out and the two twelve-second ones are not repeated text either.

**What this screen is NOT.** An accuracy measurement. A catalogue LRC carries ~0.3 s of its own
uncertainty (L39), has an unknown per-song offset, and is arm D's own prior, so it cannot
adjudicate the gate's 250 ms clause and never certifies (ADR-0006, rule 1). It can only separate
tenths of a second from tens of seconds — which is the question it was run to answer.

**What it answers.** Whether the medley result was an artifact of medleys (four unrelated
sentences separated by silence, with nonsense `[prev, next]` decoder context — ADR-0003's own open
question). It was not: multi-second unflagged errors appear on real accompanied songs whose LRCs
are the most trustworthy in the corpus. Clause 2 exists to forbid exactly this pattern.

**Still unevaluated, and not claimed:** the `human-onsets` column has zero certifying songs. None
of the corpus's seven can serve — five have catalogue LRCs, akfg's truth is `coarse-captions`, and
all are `exposure: previously-used-in-development`, so a blind pass is no longer available on any
of them.

**Reproduce:**

```sh
node experiments/phase0/score.mjs --manifest .cache/pjs-per4/manifest.json
node experiments/phase0/lrcScreen.mjs --shipped
```

### L63 — nothing flags arm D's catastrophic lines (MEASURED, NO-GO)

- **Date:** 2026-11-25. **Instruments:** `experiments/detector/signals.mjs` and
  `experiments/detector/armE.mjs`. **Gate pre-registered before any arm existed**, in
  `experiments/detector/2026-11-25-reliability-signal.md` (commit `163e811`).
- **Question:** L62 showed D's median is fine and its tail is not. An aligner wrong 7% of the
  time that *says which* 7% is shippable; one that is confidently wrong is not. Does any cheap
  signal separate the 16 catastrophic lines from the 186 stable ones?

| arm | recall (≥ 12 of 16) | false alarms (≤ 28 of 186) |
| --- | --- | --- |
| A order | 0 | 0 |
| B spacing | 0 | 8 |
| C window-shift disagreement (own subset) | 1 of 8 | 8 of 97 |
| D `pinned`, the product's flag | 0 | 10 |
| A ∨ B | 0 | 8 |

- **The mechanism, measured:** the catastrophes do not break order or spacing because D is
  smoothly, self-consistently wrong. It takes the first line after a long instrumental and pulls
  it back to the end of the previous section, **inverting the gaps either side of it** (veil 4:
  prior 15.9/3.0, D 3.5/15.2; same shape on veil 19, guitar 18 and 34, recollect 25,
  going-my-way 14), and the error tracks the break's length. Same family as L37's prior-following
  lines, but these are not pinned, so the existing flag is blind to them.
- **Arm E (gap inversion)** was pre-registered against the PJS medleys rather than the songs that
  produced the hypothesis, and scored **0 of 20**. But 19 of the 20 medley catastrophes are the
  *last* line of a four-line medley — a different failure (no following context) from the
  post-instrumental entry E targets. E's own case is therefore untested, and re-testing it on the
  five songs would be tuning on the data.
- **Also measured, and worth its own line:** `pinned` fires on **79 of 80 correct** medley lines
  and **0 of 20 wrong** ones. The product's reliability flag is inverted there, not weak.
- **Consequence:** the "mark the bad lines, show the rest" fallback that would have made D's 7%
  tail shippable has no detector behind it (ADR-0007).
- **Reproduce:** `node experiments/detector/signals.mjs` and `node experiments/detector/armE.mjs`
  (local runs in `.cache/phase0/runs`, `.cache/pjs-per4`).

### L64 — tap-a-few-and-interpolate fails its gate on every song (MEASURED, NO-GO)

- **Date:** 2026-11-25. **Instrument:** `experiments/anchors/tapsVsAccuracy.mjs`.
  **Gate pre-registered before the simulation was written**, in
  `experiments/anchors/2026-11-25-taps-vs-accuracy.md`: build only if, at k ≤ 6 taps, ≥ 85% of
  **untapped** lines land within 1.0 s of the reference on ≥ 4 of 5 songs.
- **Measured:** the best cell at k ≤ 5 is **50%**, and **no song reaches 85% even at k = 12**.
  Tapping the longest silences: 7–41% at k ≤ 5, 25–61% at k = 12. Tapping every nth line:
  7–50% at k ≤ 5, 37–72% at k = 12. Neither interpolation rule (even spacing, or in proportion
  to character count) wins consistently — the choice between them is noise next to the error.
- **Reference:** each song's catalogue LRC, centred on its median shift. A reference, not truth
  (L39, L62), but the question is "within about a second" and both rules face the same reference.
- **Non-monotonic when tapping the longest silences** (veil 18% at k=3, 7% at k=5), checked and
  real: the biggest breaks cluster early, so the song's tail falls beyond the last anchor and is
  extrapolated from the median line gap.
- **Why, stated so it is not re-proposed:** a line's timing is not predictable from its
  neighbours. Held notes, breaths and instrumental bars break the assumption that the span
  between two known points divides by line or by character. The information is in the audio, not
  in the lyric sheet.
- **Consequence:** a song is timed because it arrived timed, because every line was tapped, or
  because something reads the audio. There is no cheap middle — L62, L63 and L64 reach that from
  three directions.
- **Reproduce:** `node experiments/anchors/tapsVsAccuracy.mjs`.
### L65 — 95% of a real playlist already has synced lyrics; the aligner serves 6 songs in 111 (MEASURED)

- **Date:** 2026-11-25. **Instrument:** `experiments/coverage/lrclibCoverage.mjs` against the
  owner's **Weeb Bangers** playlist (111 songs), whose LRCLIB record ids were resolved by the
  `japanese-learning` project's 2026-10 pipeline (`song-coverage.csv`, on the owner's external
  volume — not committed).
- **The question nothing here had asked.** L62–L64 measured the aligner from three directions.
  None measured **how often an aligner is needed at all.**

| state | songs |
| --- | --- |
| **synced lyrics on LRCLIB** | **105 of 111 (95%)** |
| no LRCLIB record (hand-sourced in that pipeline) | 5 |
| record exists, plain text only | 1 |

- The six are: 大好きなのに (Kylee), Dazzling Smile (Shihoko Hirata), 幸福のすゝめ (LEEVELLES),
  Clear Mind – Acoustic ver. (Masaaki Endoh, plain-only), BURSTY GREEDY SPIDER (Konomi Suzuki),
  Will, Death, and Poetry (Losstime Life).
- **What this does NOT say.** That 95% of the playlist *plays correctly*. A synced record can be
  for a different cut: guitar-loneliness's LRC is version-exact, veil's is −0.02 s, but
  stranger-than-heaven's is a 237 s edit against 233.57 s of audio (L62). The version-mismatch
  rate is unmeasured and is the obvious next measurement; a global offset nudge, which the app
  already has, is the cheap answer where it bites.
- **Selection bias, named:** the playlist was curated by a pipeline that needed lyric *text*, so
  it may lean toward well-covered songs. Text availability is not timing availability, so the
  bias is partial, not total — but a different library could be worse.
- **Consequence:** the hole ADR-0007 leaves is 6 songs in 111, and 5 of those are not on LRCLIB
  in any form, so no aligner that starts from a prior would have helped them either. Tap-along
  covers them.
- **Reproduce:** `node experiments/coverage/lrclibCoverage.mjs <song-coverage.csv>`.

### L66 — a timestamp-only check cannot tell a nearly-right cut from the right one (MEASURED, NO-GO; arm A ships)


**Measured 2026-11-25.** Gate pre-registered before the first run in
`experiments/fit/2026-11-25-does-this-lrc-fit-this-song.md`: recall ≥ 80% of mismatched pairs and
false alarms ≤ 5% of matched pairs, each arm judged alone. **No arm met it.**

Why it was asked: with ADR-0007 proposing no automatic alignment, a catalogue LRC is the app's main
path (L65: 105 of the owner's 111 songs have synced lyrics on LRCLIB), which makes L65's unmeasured
risk the dominant one — a synced record that belongs to a **different cut** than the user's file.
What the app checked before this: LRCLIB's server applies its own ±2 s duration rule to `/api/get`
(rung 1) and nothing else does anything. Rung 2's chosen candidate and an imported `.lrc` file had
**no fit check at all**, and none of the three looked at the lyric timestamps.

105 matched pairs (each synced record's lyrics against its own declared duration), 291 mismatched
pairs over 72 songs (record X's lyrics against sibling record Y's duration, |dX − dY| ≥ 10 s).
Thresholds read off the matched population only — *G* = 41.6 s, ratio ∈ [0.754, 0.974] — which
fixes false alarms at ~5% by construction and leaves recall as what the arm earns.

| arm | recall | false alarms | gate |
| --- | --- | --- | --- |
| A — a line starts after the audio ends | 49% | **0%** | fail (recall) |
| B — trailing gap > *G* | 23% | 5% | fail (both) |
| D — span ratio outside [lo, hi] | 65% | 6% | fail (both) |
| A or B | 73% | 5% | fail (recall) |

Arm C (declared vs audio duration) was **not evaluated**: the pairs are built from that difference,
so scoring it here would be circular. It is also the one rung 1 already has, from LRCLIB's server.

**Split by how far apart the two cuts are, which is the finding that matters:**

- 131 pairs ≥ 60 s apart (a TV-size record against the full song): arm A catches **85%**.
- 116 pairs < 30 s apart (an edit, a single version, a remaster): arm A catches **13%**;
  A-or-B, 34%.

So the gross mismatch is caught and the near one is not — and the near one is the dangerous one,
because the first verse looks right and the drift arrives later. B and D were the arms aimed at it
and neither earned its place.

**What shipped, per the gate's fail branch:** arm A alone, as `pastEndLines` in `:align`, shown as
a banner on the player over any song whose visible times (anchors applied) run past the end of its
file. **It carries no tolerance, and that is not an unmeasured threshold** — the statement is
arithmetic, and the cost of strictness was measured: of the 105 real records, none has a line past
its own declared length, so false alarms are 0% measured as well as 0% by argument. A rung-2
candidate also now states its length as a difference from the user's file (`lengthComparison`),
which is arithmetic too: nothing is hidden, reordered or marked unsuitable, because no measured
cut-off separates a usable record from an unusable one.

**What is therefore still true after this change:** nothing in the app verifies that a synced
record fits the audio, and no wording may say it does. The app states what arithmetic knows and
leaves the verdict to the user pressing play. L65's version-mismatch *rate* remains unmeasured —
this screen measured what a detector can do, not how often the problem occurs on the owner's files.

**Limits (written into the gate doc before the run, not afterwards):** a declared duration is
metadata, not a measurement of the user's file; the matched pairs are presumed correct because a
pipeline matched them, and none was heard; the playlist is one person's, curated by a pipeline that
needed lyric text.

**Reproduce:**
`node experiments/fit/fitScreen.mjs "<song-coverage.csv>"` (records cached under `.cache/fit/`, so
a re-run needs no requests), then
`cd android && ./gradlew --rerun-tasks :align:test :app:testDebugUnitTest`.

### L67 — A download site's tail in the filename, measured against LRCLIB's search

**Why:** the first real-song run (2026-11-28) found that every audio file on the owner's device is
downloader output with **no embedded title or artist tags at all**, so `tagsFromFilename` decides
every song's name. Each name ends in a bitrate and the site's host, which both goes into the
lookup and fills the title bar. The question was whether removing that tail is worth doing, and
how much of the problem it actually solves.

**Method:** the owner's ten local audio files, by filename only. For each, `GET /api/search` with
`track_name=<name>` — the parameter the app really sends (`searchUrl`), not the free-text `q`,
which answers differently and would have overstated the result. Counted: files returning at least
one candidate. No lyric text was read, stored or printed (rule 6).

| name sent | files with ≥1 candidate |
| --- | --- |
| as-is, extension removed | **1 / 10** |
| with the download tail removed | **2 / 10** |
| tail removed, then `-`/`_` turned into spaces | **2 / 10** |

**Result, and the honest size of it:** removing the tail recovers **one** more file out of ten.
The larger, non-numeric gain is that all 7 downloader files get a title that reads as a title
instead of one ending in a hostname. The remaining 7 fail for a reason no filename rule can fix:
the name is a sentence a downloader wrote ("…-opening-full-…-lyrics"), or a bare song name with no
artist, and `/api/get` needs both names. **A rename in the app, which does not exist, is what
unblocks those — not more parsing.**

**Dead end (measured, do not retry):** turning `-` and `_` into spaces after stripping the tail
changed nothing, 2/10 either way. LRCLIB's search is insensitive to it. It is not in the shipped
rule.

**The constants, and why they are these:** a tail is dropped only on two shapes that are
unmistakably a machine's — a host with **two or more** dots, or a host of any depth with a
**bitrate** (`\d{2,4}k?(bps)?`) immediately before it. A bare trailing number is never dropped on
its own. This is deliberately strict because there is still **no rename in the app**, so a word
taken off a real title could not be put back. Checked against 6 adversarial names that must
survive untouched ("Song - 1999", "Blink-182 - 2001", "Artist - Track 128", "Artist - Song.live",
"U.S.A.", a name that is nothing but a tail): **0 of 6 altered**, pinned in `AudioTagsTest`.

**Reproduce:** `cd android && ./gradlew --rerun-tasks :prepare:testDebugUnitTest` for the rule.
The 10-file table is a one-off against a live service over local files that are not in the
repository; the method above is the whole of it.
### L68 — `q` versus `track_name` on rung 2: NO CHANGE (gate failed)

**Why:** while measuring L67 it looked as though the app was asking LRCLIB the wrong way.
`searchUrl` sends `/api/search?track_name=…`, and the free-text parameter answers very
differently: for one of the owner's files, `track_name=road to tomorrow` returns **0**
records where `q=road to tomorrow` returns **17**. On raw result counts, `q` looked
clearly better.

**Gate, written before the first run** (`experiments/lookup-query/README.md`): switch
rung 2 to `q` only if (1) `q` finds a usable record for strictly more files in some
regime, **and** (2) `q` never loses a file that `track_name` found. Crucially, a probe
counts as a hit only when the returned list contains a record whose duration is within
**±3 s of the user's own file** — not merely when the list is non-empty. Twenty wrong
records are worse than none: they cost a decision and invite a wrong pick.

**Method:** the owner's 10 local songs (a 7 s practice clip in the same folder is skipped
and reported). Two name forms — the filename with the L67 tail removed, and a title and
artist typed by hand — each asked both ways. Rung 1 (`/api/get`) was out of scope
throughout: it is an exact lookup and keeps sending exact fields.

| how the name is got | `track_name` | `q` |
| --- | --- | --- |
| from the filename | **2 / 10** | **2 / 10** |
| from a typed name | **5 / 10** | **5 / 10** |

**Result: the gate fails on condition 1 and rung 2 is unchanged.** `q` finds a usable
record for exactly the same files; it loses none, but it gains none either. It is also
slightly *worse* where both succeed: over the five typed-name hits the first matching
record sits at ranks 1,1,2,1,1 under `track_name` and 1,1,1,3,3 under `q`, so `q` pushes
the right answer further down the list the user reads.

**What the initial observation actually was:** `q` returns *more records*, not *better*
ones. Result count is not recall, and the gate existed to catch exactly that. Had the
decision been made on the 0-versus-17 number alone, the app would have shipped a change
that found nothing new and ranked the right answer lower.

**The more useful number this produced,** and the one that bears on what the app is worth:
with a correct title and artist typed in, only **5 of the owner's 10 songs** have a
length-matching record on LRCLIB at all. Three return nothing under any spelling
(Japanese titles), and one — a First Take live recording — has only studio cuts 1:55 out.
Catalogue coverage, not the query, is the ceiling on automatic preparation here.

**Limits, stated before the run:** a duration match is a proxy for the right record, not
proof; nothing was heard. Ten files, one person's library, heavy on Japanese titles; this
does not generalise to another catalogue. Where a title and artist could not be
established with confidence, the file was probed by title only.

**Reproduce:** `node experiments/lookup-query/probe.mjs <folder-of-audio-files> [names.json]`
### L69 — fitting a wrong-cut record to the audio: NO-GO, and not for the expected reason

- **Date:** 2026-11-28. **Instrument:** `experiments/lrc-fit/fit.mjs`. **Gate pre-registered
  before any code existed**, in `experiments/lrc-fit/README.md`.
- **Question:** L68 found that only 5 of the owner's 10 songs have a record whose length matches
  their file, and that the others often *do* have a record — for a different cut. Can a global
  affine map (`t' = scale·t + offset`) put such a record on the user's audio well enough to sing
  to? Arms: **A0** the record untouched, **A1** scale by declared-duration ratio, **A2** that plus
  one tap on line 1, **A3** two taps (first and last line), which determines the map exactly.

**The corpus turned out not to contain the case.** Of the owner's songs, 3 have a reference
record and a differing-duration record with enough matched lines; 4 have no reference at all.
And on every one of the 16 pairs, **A0 — the record left completely alone — already puts 100% of
matched lines within 1.0 s of the reference** (74–82% within 0.5 s, worst 1.0 s).

| arm | pairs ≥85% within 1.0 s | worst line seen |
| --- | --- | --- |
| A0 (untouched) | 16 of 16 | 1.0 s |
| A1 (scale by duration ratio) | 0 of 16 | **17.5 s** |
| A2 (ratio + 1 tap) | 0 of 16 | 15.3 s |
| A3 (2 taps) | 15 of 16 | 1.0 s |

**So a record whose declared duration differs mostly carries the same timings.** These are not
different cuts; they are the same recording catalogued under different albums and uploaders, with
unreliable `duration` metadata. There is nothing for a fit to repair.

**The one real different-cut case cannot be scored here.** The 393 s First Take recording has only
278 s studio records — and precisely because no matching record exists, there is no reference to
measure a fit against. This is structural, not a gap in effort: wherever fitting would be needed,
truth is absent by definition. Measuring it would need a reference built by hand.

**The finding worth carrying forward, and it is a real one: never scale by declared duration.**
A1 is the obvious implementation of this idea and it is *catastrophic* — 0 of 16 pairs usable,
single lines up to 17.5 s out, on records that were correct before it touched them. The duration
field is metadata, not a measurement, and the first run of this probe found LRCLIB records
claiming 8 s whose lyrics run past 200 s (dropped by a coherence filter added mid-spike; the gate
was not touched).

**Consequence for L68.** That entry's hit test was `|record.duration − file duration| ≤ 3 s`. This
spike shows that field is unreliable, so **L68's 5-of-10 is a floor, not an estimate**: a usable
record with a wrong duration would have been counted a miss. The direction of the error is known;
its size is not.

**Verdict: do not build the fit.** Both gate conditions fail, and the deeper reason is that the
problem it addresses is either already solved by leaving the record alone, or unmeasurable here.

**Limits:** three songs, one library; a version-matching record is a reference, not truth (L39);
a "different cut" is not one thing, and this corpus separates none of them.

**Reproduce:** `node experiments/lrc-fit/fit.mjs <folder-of-audio-files> [names.json]`
(records cached under `.cache/lrc-fit/`, which holds lyric text and is not committed).
### L70 — approach B scored on user effort: FAILS today, and says what to build first

- **Date:** 2026-11-28. **Instrument:** `experiments/effort/actions.mjs`. **Gate and method in
  `experiments/effort/README.md`, written before the numbers were put together.**
- **Not ADR-0003 re-litigated.** That gate asked whether arm D is accurate enough to be the
  engine; a required column failed and that stands. This asks whether arm D's output is a cheaper
  **starting point** than nothing. A draft can be worth having while being far too inaccurate to
  trust. Arm D is not re-scored: L62's table is taken exactly as published.
- **Declared:** L62's per-song table was already read, so no threshold chosen now is honestly
  pre-registered against it. The threshold is therefore argued from the user's own complaint —
  "a bunch of work", so a route must at least **halve** it — applied to every song including the
  one already known to be worst, and the result is offered as a **screen, not a certificate**.

**Counted:** user actions to get every line right. Tapping every line costs `N`. Starting from the
draft costs `cost × B`, where `B` is the lines the user bothers to fix. Both need a full listen, so
listening is not what separates them and is not counted.

| | guitar | recollect | stranger | veil | going-my-way | worst | verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| lines | 36 | 47 | 59 | 48 | 31 | | |
| **nudge (3 actions), fixes >1 s** | **1.00×** | 1.42× | 3.28× | 4.00× | 5.17× | **1.00×** | **FAIL** |
| tap-to-fix (1 action), fixes >1 s | 3.00× | 4.27× | 9.83× | 12.0× | 15.5× | 3.00× | PASS |
| nudge (3 actions), fixes only >2 s | 3.00× | 3.92× | 4.92× | 5.33× | 10.3× | 3.00× | PASS |

**The gate is the first row — the only affordance that exists — and it fails.** On
guitar-loneliness, starting from the aligner's draft and nudging its 12 wrong lines costs
*exactly as many actions* as tapping all 36 from scratch. The aligner buys nothing on the song
that needs it most.

**Two things flip it, and neither is a measurement.**

1. **A one-tap per-line fix.** There is none: `TapSession` times lines strictly in order from
   line 0 (`nextLine = times.size`), so line 17 cannot be re-timed on its own. Correcting one line
   means long-press → nudge screen → drag → done, three actions. Give the player "tap this line's
   start as it plays" and the worst song goes 1.00× → 3.00×.
2. **What the user will tolerate.** At >1 s it fails; at >2 s the same affordance passes at 3.00×.
   Nobody has measured how wrong a line must be before this user bothers to fix it, and the
   verdict turns on it.

**Consequence — build the correction, not the aligner.** Per-line tap-to-fix is small, lives
entirely in code Android already has (anchors, `applyAnchors`, `TapSession`), helps whether or not
an aligner ever arrives, and is what moves approach B from FAIL to PASS. Porting a pipeline first
would be building the expensive half on top of a missing cheap one.

**Also worth recording: approach B needs no Kotlin port to be tried at all.** ADR-0007 already
notes the PWA keeps its pipeline and that preparation there plus `.lrc` export is a working route
into Android. One real song prepared that way would measure the whole question end to end, on
shipped software.

**Limits:** five songs, one library, one aligner run, same corpus and caveats as L62. Actions are
a proxy for effort — a tap placed in real time is not the same work as a drag made at leisure, and
both count as one. `B` assumes the user finds every wrong line; L63 measured that nothing marks
them, so this **understates** the draft route's real cost.

**Reproduce:** `node experiments/effort/actions.mjs`
### L71 — what the PWA's draft would actually cost in taps: NO-GO, and where it breaks

- **Date:** 2026-11-29. **Instruments:** `scripts/e2e-align.mjs` (existing; runs the real
  pipeline fresh in Node, not stored transcripts — L32/L33) and
  `experiments/draft-quality/`. **Gate written before any run.**
- **Question:** with per-line tap-to-fix built (PR #80), L70's effort gate passes at either
  tolerance, so an aligner's draft is worth having **if the draft is any good**. ADR-0007 records
  the route that needs no new code: prepare in the PWA, export `.lrc`, import on Android. How many
  lines would the owner have to tap after importing it?
- **Gate:** ≤10% of lines more than 1.0 s from truth on every song rebuilt, and no song over 25%.
  Both argued from the complaint ("a bunch of work" → "a few taps"), not from any result.
- **Deciding frame: ABSOLUTE error**, per `e2e-align.mjs`'s own documentation. It prints the
  residual frame with the median whole-song offset removed; the scorer reconstructs absolute =
  residual + offset. Android has no global-offset control, so a constant lag is tapped out line by
  line.

| song | sheet | lines | offset | **taps needed** | **share** | p50 | p90 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| veil | Japanese | 48 | +0.11 s | 5 | **10.4%** | 0.23 s | 1.91 s |
| guitar | Japanese | 37 | −0.05 s | 9 | **24.3%** | 0.40 s | 10.66 s |
| recollect | mixed JA/EN | 61 | −0.33 s | 34 | **55.7%** | 1.30 s | 6.90 s |
| stranger | mixed JA/EN | 65 | **+7.94 s** | 63 | **96.9%** | 7.07 s | 10.43 s |

**Gate 1 fails on 4 of 4; gate 2 is violated twice. The draft route does not turn this into a few
taps.** Even the best song is a fifth over the bar.

**Where it breaks is legible, and it is not uniform.** The two Japanese-only sheets cost 10% and
24% of lines; the two genuinely mixed JA/EN sheets cost 56% and 97%. Whatever is wrong is
concentrated in mixed-language songs, which is the same area L62's own worst cases sat in.

**Stranger is carried by a 7.94 s constant lag**, not by bad structure: its residual share is 64.6%
against an absolute 96.9%. This is exactly why the absolute frame decides. It also names a cheap
product lever the app does not have — **one whole-song offset control would turn 21 of those 63
taps into a single drag**. Not a fit by declared duration, which L69 measured as catastrophic: a
lag the user sets themselves.

**The pipeline's own labels do not find its bad lines, on a different pipeline from L63's.** On
guitar: `review=0` while 9 lines are over a second out. L63 measured this for arm D's signals; it
holds for the shipped PWA labels too.

**Cost:** 127–252 s per song on CPU in Node, roughly one play-through of compute per song. The
browser uses WebGPU, so this figure bounds nothing except the Node path.

**Instrument bug found before any verdict was recorded.** The first build of the corpus took the
first LRCLIB record whose length matched the file, and for 3 of 4 songs that was a **romaji
transliteration**. The sheet-language detector then reported `en`, Whisper transcribed Japanese
audio as English, and guitar scored a 39.85 s median error at 100% of lines. That measured the
fixture, not the pipeline. The builder now prefers a Japanese-script record among those that fit
(guitar: 0 → 498 Japanese characters) and the three songs were re-run. The gate was untouched.

**Product observation, independent of the verdict:** LRCLIB holds romaji and Japanese records for
the same song side by side — 15 records fit guitar alone — and the app's candidate list shows
length, title, artist and album but **nothing about the script**. A user can adopt a romaji sheet
by accident, and it changes what the app can do with the song.

**Limits:** four songs, one library, one configuration; a catalogue LRC is a reference, not truth
(L39); the lyric text came from the same record as the truth, the best case for text matching.

**Reproduce:** `node experiments/draft-quality/fixtures.mjs <slug> <mp3> <title> [artist]`, then
`sh experiments/draft-quality/run.sh <out>`, then `node experiments/draft-quality/score.mjs <out>`.
Logs contain lyric text and stay outside the repository (rule 6).

---

### L72 — the 16 kHz downsample had no low-pass at all: fixed, and the first fix was worse than the bug

- **Date:** 2026-11-29. **Instrument:** `scripts/resample-fidelity.mjs` (new) and
  `tests/ai-pipeline/resampleTo16k.test.ts`. Recovered from the never-merged local branch
  `isolate-vocals-nudge`.
- **Question:** `resampleTo16k` took `data[floor(i * ratio)]` and filtered nothing. Whisper's
  input is produced by this function on every transcription. How much does it damage the audio,
  and does the box filter proposed on that branch fix it?
- **Frame:** error against an ffmpeg windowed-sinc resample of the same file, in dB relative to
  the reference's own level, over the six local mp3s. A **signal-fidelity** frame, deliberately:
  it needs no truth and no model run, and it is stable across model and tuner changes.

| song | rate | no filter (old) | box filter | windowed-sinc (shipped) |
| --- | --- | --- | --- | --- |
| veil | 48000 | −19.6 dB | −16.6 dB | **−42.8 dB** |
| guitar | 48000 | −20.2 dB | −14.9 dB | **−43.7 dB** |
| stranger | 48000 | −20.7 dB | −17.9 dB | **−44.8 dB** |
| recollect | 48000 | −16.4 dB | −14.1 dB | **−39.2 dB** |
| akfg | 48000 | −21.5 dB | −17.0 dB | **−43.5 dB** |
| going-my-way | 48000 | −19.7 dB | −14.2 dB | **−40.7 dB** |
| **mean** | | **−19.7 dB** | **−15.8 dB** | **−42.5 dB** |

**The bug is real and large.** Tone response: with no filter, 9 kHz, 11 kHz, 15 kHz and 20 kHz
tones all pass at **full amplitude** into 16 kHz output whose Nyquist is 8 kHz. That energy does
not vanish, it reappears inside the voice band. Shipped, those same tones come through at −78 dB
or below while 440 Hz–6 kHz stay flat to within 0.1%.

**The whole-number ratio is not a reprieve, which is the part worth remembering.** The branch's
commit message said 48 kHz sources were "unaffected-or-better". Every song in the corpus is
48 kHz, ratio exactly 3, and decimating by 3 with no filter folds 8–24 kHz into 0–8 kHz. The
response is identical at 44.1 kHz and 48 kHz.

**The box filter from the branch measured WORSE than no filter at all — −15.8 dB against
−19.7 dB, on all six songs.** It does suppress aliases, but a box is a bad low-pass: 3.8 dB down
at 6 kHz, inside the band Whisper uses, while still leaving 9–15 dB of stopband. Against a correct
resample the passband it destroys outweighs the aliases it removes. An area-weighted variant with
fractional endpoints was also measured: better at 15 kHz (−23.1 vs −12.9 dB) and gentler on the
passband, but *worse* at 11 kHz — a different filter, not a better one. Both were abandoned for a
windowed sinc, which needs no such trade.

**Constants, per rule 2.** `ZERO_CROSSINGS = 16`: error falls monotonically with filter length
(4 → −30.2 dB, 8 → −35.5, 12 → −39.1, 16 → −42.8, 24 → −51.5, 32 → −73.8) at a cost linear in
length (16 costs 1.9 s for a 219 s song in Node; Demucs already spends ~1.4× audio length). 16 is
where it stops mattering: a 128 kb/s mp3 carries its own coding noise around −30 to −40 dB in
band, so error below that is buried by the source. `CUTOFF = 0.95`: measured alternatives scored
worse (0.90 → −34.1 dB, 0.98 → −37.9, 1.0 → −34.7), **but that comparison is confounded** — the
reference uses 0.95 as well, so matching it is rewarded. Read it as a conventional 5% transition
band the measurement does not contradict, not as an independently optimised value.

**Instrument bug found and fixed before any verdict was recorded.** The first version reported
≈−10 dB for *every* resampler, which is far too high for any of them and was the tell. ffmpeg's
`-ac 1` downmix does not use the same scale as averaging the channels here — measured at 0.7033,
near 1/√2 — and that gain mismatch alone swamped the difference being measured. mp3's 530–580
sample encoder delay is a second trap: ffmpeg trims it, the decoder here need not, so a ±4-sample
alignment search cannot find the offset. The scorer now divides out the least-squares gain and
finds the delay by correlation over ±2048 samples.

**What this does NOT establish.** It is not an alignment-accuracy claim. The branch's original
figure (veil 0.042 → 0.583 of lines within 0.5 s) was scored against the `lrc-truth` fixtures,
which are absent from this machine and which rule 1 calls not truth in any case. **No song in
`benchmarks/sync` can certify an accuracy claim today:** `will-death-poetry`'s human onsets are
status `draft`, not `adjudicated`; `akfg-first-take` is `coarse-captions`, which ADR-0006 bars;
the other five are `unverified-lrc`. So the fix is argued from the signal, where the evidence is
unambiguous, and the end-to-end effect is **unmeasured**. Adjudicating one annotation would make
it measurable.

**Reproduce:** `npx tsx scripts/resample-fidelity.mjs` (needs ffmpeg and the untracked mp3s in
`public/e2e`), and `npx vitest run tests/ai-pipeline/resampleTo16k.test.ts` for the tone response.
The instrument prints sample rates and decibels only, never lyric or transcript text (rule 6).

## L73 — passage practice without whole-song timing (NATIVE CHECKS, NO ALIGNMENT CLAIM)

2026-12-04. The owner approved the minimalist player and explicitly requested implementation
before the private real-song trial in the design spike. That trial remains unrun; do not infer
usability acceptance from screenshots or automation. ADR-0008 records the scope.

**Measured:** `PracticePlaybackTest` passed six cases on the API-35 arm64 emulator: repeat,
repeat-off endpoint, pause and seek during a gap, protected noisy/headset broadcast, and competing
audio focus. The last three synthetic cycles sought back at reported end-position overshoots of
8/4/4 ms. An earlier run observed 6/27/1 ms. These small samples are observations, not a latency
bound, audible splice review, or lyric alignment accuracy. Service polling is 20 ms; there is no
UI frame dependency. The real app flow also observed a wrap with the screen off.

**Manual timing preservation, before → after, in the native scoped-capture fixture:**

- Selected stored line keys 1/2/3: no pins → user pins at 1500/2500/3500 ms, matching input taps.
- Outside line key 5: user pin at 6500 ms → the identical row, including its write time.
- Computed line starts: all null → all null. A/B save alone wrote no anchors at all.

This checks the storage/input contract against synthetic known values, not human vocal onsets.
The aligner, resolver, transcription and existing confidence gates were not changed.

**Other checks:** 413 Kotlin/JVM unit tests have zero failures; 20 data instrumentation cases
passed, including the actual exported v1-schema migration and a fresh v2 seeded install. Four
distinct app instrumentation flows passed: untimed setup/preview/save/manual practice and
screen-off repeat; scoped follow and lookup with a preserved pin; scoped tap saving preserving
an outside pin; and rotation/dark mode/2× font layout. The layout/untimed flows were rerun after
the final visual changes. The two JS seed/dictionary suites passed 25 tests. No original test
ratchet was loosened; the seed test's schema fixture advanced from 1 to 2 to keep checking the
currently shipped identity. Screenshots use only original demo text.

**Design constants:** three logical lines is the owner's choice. 64 dp is a minimum focus-slot
layout height, not a timing threshold; wrapped content may grow and scroll. The 144-dp base
timestamp-field width scales with font size and wraps, with portrait/landscape/large-text checks.
2/5-second repeat gaps are selectable UI presets, default off, not measured learning optima.
No new model, service or downloaded dataset was added.

**Reproduce:** from `android/`, run the six modules' unit-test tasks; then
`:data:connectedDebugAndroidTest` and `:app:connectedDebugAndroidTest`. Run the playback tests
separately with `:playback:connectedDebugAndroidTest
-Pandroid.testInstrumentationRunnerArguments.class=net.ninjaruss.utasync.playback.PracticePlaybackTest`.
The headset test needs a rooted emulator to emit the protected system broadcast; it does not
grant the app that privilege. From the repository root, run
`npx vitest run tests/scripts/buildJapaneseDb.test.mjs tests/scripts/buildAuditDigest.test.mjs`.
Real-song listening, a TalkBack session and Android 16 remain unverified. Nothing was published.

## L74 — compact Focus spacing after owner feedback (NATIVE LAYOUT CHECK)

2026-12-04. The owner found the equal-height Focus rows too spread out. Removed viewport-third
slots and absent-neighbor placeholders. The real rows now form a centered group at natural
height, with 8-dp vertical row padding and 4-dp separation, while retaining a 48-dp minimum
row hit target and scrollable wrapping. These are visual layout choices, not learning or timing
thresholds. This supersedes L73's original 64-dp minimum slot; the playback clock is unchanged.

Reran the existing untimed practice flow and the rotation/dark/2×-font flow on API 35: both
passed. Inspected native screenshots in portrait, landscape and large text. Images are named
native-focus-compact*.png in the chat's visualization folder. The development APK was rebuilt;
git diff --check passed. Real-song usability and Android 16 remain unverified.

## L75 — larger Focus typography (NATIVE WRAPPING CHECK)

2026-12-04. The owner approved enlarging the focused line to 36 sp with 20-sp neighboring
cues. Focus uses Material displaySmall for the selected line and 20/28-sp type/line height
for its neighbors; full-sheet and correction styles are unchanged. These role sizes remain
stable across phrases, honor Android font scaling, and wrap without per-line shrinking.

The two relevant native flows passed again on API 35. The layout fixture now includes an
original long Japanese phrase, checked in portrait, landscape, dark mode and 2× system text.
Inspected the actual wrapped text and fixed controls in screenshots. A further layout run
passed after strengthening screenshot capture to wait for a committed view frame: accessibility
had initially reported the new font configuration while the screenshot still showed the old
surface. The final normal- and large-text screenshots are distinct rendered frames.

Images: native-focus-large-lyrics*.png in the chat visualization folder. Development APK rebuilt;
git diff --check passed. Playback and timing logic were not changed. This is a layout check,
not a real-song usability, listening, TalkBack or Android-16 claim.


## L76 — practice controls, screen-off repeat and song endings (NATIVE CHECKS)

2026-12-04. Owner approved the design-review practice follow-up and requested screen-off line
repeat plus clear end behavior. Implemented direct Repeat, separate passage/line/song options,
all selected words by default for untimed passages with a per-song manual-Focus preference,
optional passage hide/reveal, contextual selected-word study and bounded one-shot replay.
Full-line study preserves existing dictionary roles/readings; unknown line boundaries offer
passage replay, never fabricated word timing. Hidden lyrics leave the accessibility tree.
Active foreground player practice requests keep-screen-on only while resumed, released when
paused/backgrounded/disposed. The hardware power button can still turn the display off.

Media3 local wake mode plus WAKE_LOCK supports playback. A service-owned partial CPU lock spans
repeat playback/gaps and releases on pause, error, clear or service release. System controls
receive a Repeat custom action and validated resolved line-start/key maps, without lyric text.
Preview/study/capture cannot be converted into loops by this external command; invalid map
replacements cannot leave old cached line targets offered. No dependency/service/model added.

Whole songs stop by default; Play at EOF restarts at 0. Song repeat is explicit. Line/song Off
allows normal playback to EOF; passage Off stops at B once. Switching Off during the final gap
must not restart the song. EOF ranges now use Media3's actual ENDED state: seeking to duration
can produce duration-minus-one-ms and READY instead. One-shot passages at EOF finish and their
next Play restarts at A. The test asserts ended/paused/stable position, not an unsupported claim
that a clock rounds to one exact millisecond. This changes playback handling, not lyric timing
or alignment. The existing 20-ms service cadence and 0/2/5-second gap presets are unchanged.

Verified on API35 read-only emulator with original synthetic text/audio:
- 157 affected Kotlin/JVM tests (app 152, playback 5), no failures.
- 15 playback regression cases passed, covering boundaries, final-line gaps, repeat Off during
  gaps, EOF replay, one-shot passage EOF, stale maps, task-mode protection, error/pause/seek,
  headset removal and audio-focus interruption. Active power locks are checked separately from
  Android diagnostic history. Log: /tmp/utasync-repeat-ended-check.log.
- Five distinct native app flows passed: timed/untimed practice, pin-preserving scoped timing,
  layout variants and full screen-off/end/system-control flow. Four passed in
  /tmp/utasync-practice-app-final.log; the untimed case passed again in
  /tmp/utasync-passage-recall-check.log after replacing a transient-buffer-frame assertion with
  a check that audio actually resumes. The EOF/system-control flow passed again against the
  final rebuilt APK in /tmp/utasync-native-eof-final-check.log, including actual display-off,
  final-line wraps, tapping the real system notification Repeat action, wake-lock release,
  stop/replay at EOF and explicit whole-song repeat. System UI lookup uses a single native
  query because refreshing every remote accessibility node was slow. No app failures suppressed.
- Native screenshots inspected: native-passage-all-selected.png, native-passage-hidden.png,
  native-passage-context-study.png, native-passage-selected-word.png, native-song-finished.png
  and native-notification-repeat.png in the chat visualization folder. Existing native layout
  flow passed in light/dark, landscape and 2x font scale. Development APK rebuilt.

Physical-phone deep sleep/battery policy, real-song listening/usability, TalkBack and Android16
remain unverified. This is not a guarantee about the reporting phone or audible loop accuracy.
No release has been published. Other unchanged modules retain the earlier L73 evidence; they
were not rerun merely to increase the total for this follow-up.

## L77 — web lyric navigation and LRC import repairs (CONTRACT CHECKS, NO ALIGNMENT CLAIM)

2026-12-08. Owner approved the focused maintenance pass following the UX/accuracy review.
No alignment model, onset estimator, stored song timing, or threshold was changed.

| Case | Before | After |
| --- | --- | --- |
| Step from a timed lyric into an untimed row | Seeks to 0; selected words disappear as current | Selects words independently; audio position and loops retained |
| Next in a timed mid-song gap | Goes to first lyric | Goes to next timed lyric relative to playback position |
| `[00:12.00][01:30.00]Synthetic chorus` | One row at 12 s; leftover tag in text | Two occurrences at 12 s and 90 s |
| `[offset:1000]` and a 12 s tag | 13 s on web, 11 s on Android | 11 s on both, for new imports |
| Offset metadata after lyric rows | Does not affect earlier rows | Applies globally |

Offset sign follows native parsing and FFmpeg's primary `lrcdec.c` implementation
(`pts = ts_start - ts_offset`, https://ffmpeg.org/doxygen/trunk/lrcdec_8c_source.html#l00216).
The former negative-offset test encoded the reversed web behavior; its expectation was
intentionally corrected and both signs, clamping, metadata-last and export/reimport were added.
Existing resolved song timings are not migrated. Repeated tags cannot hide an untimed paste row.

Checks: 270 affected player/display/navigation/parser/import/export tests passed in 42 suites;
additional source-builder coverage passed in the scoped parser run. TypeScript and scoped lint
passed (one existing hook warning). Production bundle/PWA build passed with publicDir disabled
because the existing benchmark audio symlink prevents normal public-asset copying.
The real-song untimed-swipe repro now preserves its rounded 131 s position instead of seeking 0.
A synthetic WAV fixture in the actual player passed 12 live checks; the actual Replace lyrics
paste flow imported both repeated occurrences with an offset, persisted, and survived reload.
Phone manual-selection layout was inspected at 390x844. Temporary harnesses stay in ignored
`.cache/ui-review/`; no copyrighted text was added to tests or this report.

These are import/navigation contracts, not a before/after sung-onset benchmark. ADR-0006 still
bars an accuracy certification from the current incomplete/draft corpus. The AI pipeline was
not rerun, and no claim of improved automatic alignment or physical-device gesture accuracy is made.

## L78 — web lyric swipe guard measurements (SYNTHETIC CONTRACTS)

2026-12-08. The owner's approved swipe controls introduce a 56 px minimum horizontal
travel, 1.5 horizontal/vertical ratio, 24 px screen-edge exclusion, 12 px vertical-lock
threshold, 700 ms maximum gesture duration and 500 ms post-swipe pointer-click guard.
These are initial interaction choices, not thresholds tuned against physical-phone trials.

Reproduce with `npx vitest run tests/lyrics/LyricDisplay.swipe.test.tsx`:
120 px horizontal travel steps once in each direction; 20 px travel, a 140 px vertical
scroll, a 100/80 px diagonal and gestures beginning 10 px from either edge do not step.
A 60 px vertical movement stays locked even if release is horizontal. A 1000 ms gesture,
multiple touches, cancellation and text selection do not step. An immediate synthetic
pointer click is suppressed; a fresh tap and keyboard activation remain available.
These measurements cover the guarded behaviors, not exact cutoff calibration or device
usability. A physical-phone trial remains necessary before claiming those properties.

## L79 — Android lyric controls and LRC offset port (CONTRACT CHECKS)

2026-12-08. Owner requested the approved web changes in the APK. The prewritten gate
and core trial are `experiments/ux/2026-12-08-android-player-controls.md` and
`android_control_contract.py`. Preserve ADR-0008's native manual/passage behavior.

| Contract | Before | After / measurement |
| --- | --- | --- |
| Current timed lyric | Text color/size only | Immediate accent, border and background; exactly one accessible current state |
| Horizontal lyric navigation | No native swipe | Real finger swipes move adjacent nonblank words; about 181 dp in 206/213 ms accepted in the diagnostic run |
| Manual passage navigation | Nearby-row tap | Tap, swipe and accessible actions preserve position/play intent and the exact practice range; no lyric pins created |
| Transport clarity | Play plus an unlabeled speed value | Named Speed and five-second forward/rewind; paused test reached 5000 ms and returned to 0 |
| Word study | Pauses; Done restores practice paused | Explicit Resume restores playback and the exact original range, including after a one-shot replay; Done/Back stay paused |
| LRC offset after lyric rows | Only later rows see it | A final +1000 ms offset maps 12/20/90 s tags to 11/19/89 s; negative, zero clamp and spaced repeats checked |

Gesture choices: minimum 56 dp, horizontal/vertical ratio 1.5, maximum 700 ms and
24 dp screen-edge exclusion, carried from L78 as initial native interaction choices.
Android's own touch slop arbitrates scrolling; native event consumption replaces
browser click-suppression timers. These are not calibrated physical-phone thresholds.
The pure tests reject 20 dp travel, 100/80 dp diagonals, vertical movement and 1000 ms
holds. Native instrumentation verified both directions and vertical non-navigation.
Multi-touch/cancel guards follow the native event lifecycle; physical OS gestures and
TalkBack interaction remain unverified. No acoustic timing estimator changed.

Validation: 425 JVM tests across the six CI tasks, signed APK/AAB and release-vital
lint passed. Nine Compose -> service/Room flows passed across focused API 35 runs,
including prior passage, screen-off repeat and large-type regressions. New input
harness failures were corrected using finger tool metadata, async injection and
actual UI-state waits; no product threshold or correctness assertion was weakened.
Screenshots of the current/manual cues, dark mode and 2x-type help were inspected.
The signed v0.2.0 -> v0.3.0 upgrade preserved hashes of all song, line, anchor and
saved-passage rows, with no launch crash. APK certificate matches the published
v0.2.0 key. The schema stays v2. Publication is verified separately; no sung-onset,
physical-device or Android 16 certification is claimed.
