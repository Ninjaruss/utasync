# Spike 2026-11-23: arm C — CTC forced alignment over the known lyrics

**Pre-registered before the first run.** Time box: one day. Nothing in this document was
written after seeing a number from this arm.

## Why this arm was never run, and what changed

ADR-0003 made known-text alignment the lead hypothesis. Every number this project has
measured since comes from an arm that **transcribes before it times**: arm A is the PWA
pipeline (Whisper → match), arm D is Whisper cross-attention DTW forced through the known
text. Arm C — a CTC acoustic model aligned against the known text by Viterbi — is the one
arm that times known text without guessing the words, and `experiments/phase0/README.md`
has listed it as `not run: model not cached and huggingface.co unreachable from the agent
environments` since the corpus was built.

Three things are now different, all verified before this document was written:

1. **huggingface.co is reachable** from this environment (HTTP 200).
2. **No new dependency is needed.** transformers.js 3.8.1 is already installed and exports
   `AutoModelForCTC` / `Wav2Vec2ForCTC`; `kuromoji` 0.1.2 and `wanakana` 5.3.1 are already
   dependencies, which gives text → reading → kana in Node. CLAUDE.md rule 5 is therefore
   not engaged by the arm itself — only by the model download, which is what "spike arm C"
   authorises.
3. **The thing that makes Japanese forced alignment hard is already solved.** A forced
   aligner needs grapheme → phoneme: it must know that 今日 is きょう before it can look for
   it in the audio. The `:japanese` module built for the Android understanding work does
   exactly this, and `kuromoji` does it in Node.

## The hypothesis

The measured error on this material is dominated by **transcription** error, not timing
error. Arm A's p50 of 3.69 s (ledger L48) is the cost of Whisper mishearing sung Japanese
and the matcher then placing a wrong word confidently. A CTC aligner cannot make that
mistake: it is given the words and only has to find them. If the hypothesis is right, arm C
should be better by a large factor, not a few per cent.

## The arm, concretely

1. Audio → 16 kHz mono. Inference in overlapping chunks, log-probs concatenated (CTC is
   frame-local, so a chunked posterior equals a whole-file posterior away from the seams).
2. Lyric sheet → lines → kuromoji tokens → `reading` (katakana) → wanakana → hiragana.
3. Hiragana → model token ids, direct, because the model's vocabulary **is** hiragana.
4. Viterbi forced alignment of the whole token sequence against the posterior, with a blank
   between tokens (standard CTC alignment lattice).
5. A line's predicted start is the frame of its first non-blank token × the model's stride.

### Model, and why it can only be a ceiling

| Model | Tokens | ONNX | Licence | Role |
| --- | --- | --- | --- | --- |
| `juujika/wav2vec2-japanese-hiragana-onnx` | hiragana | yes | **unstated** | primary — ceiling only |
| `facebook/wav2vec2-xlsr-53-espeak-cv-ft` | IPA | no (torch only) | Apache-2.0 | the shippable one |
| `MahmoudAshraf/mms-300m-1130-forced-aligner` | IPA | no (torch only) | CC-BY-NC-4.0 | ceiling only |

The README always described arm C as **ceiling only** and it still is, for a reason that has
changed but not improved: MMS is CC-BY-NC, and the hiragana model states no licence at all,
which grants nothing. **Neither can ship.** The only legally clean model needs torch, a
~2 GB dependency this spike does not install.

So this arm answers "does CTC forced alignment work on sung Japanese?" and explicitly does
**not** answer "can we ship it?". If the gate passes, the follow-up is a separate, costed
decision: convert the Apache-2.0 model to ONNX, or train one. If the gate fails, that cost is
never paid, which is the whole point of running the cheap ceiling first.

Only a number leaves this experiment. No model weights are committed or redistributed.

## Corpus, and the split I am freezing now

`.cache/pjs/manifest.json`, 17 medleys, `corpus-onsets` truth with per-line `uncertainty`
0.02 s from PJS phoneme labels (L50). All 17 are labelled `split: development`, so there is
no held-out set. CLAUDE.md rule 1 forbids tuning on a held-out song, so **I am declaring the
split here, before the first run, and will not change it**:

- **development** (may be looked at, may be tuned on): `pjs-medley-01` … `pjs-medley-06`
- **evaluation** (looked at once, after everything is frozen): `pjs-medley-07` … `pjs-medley-17`

Any parameter — chunk length, overlap, stride, kana normalisation, how a token with no
reading is handled — is fixed on development and then frozen. The evaluation split is scored
exactly once. If I score it, change something, and score again, the second number is
reported as development and the arm has no evaluation result.

A second corpus is on disk and is **not** part of this gate: `.cache/jamendo`, real
accompanied music with third-party hand-aligned truth (L49). Its `uncertainty` is 0.3 s, an
evaluation tolerance rather than annotation precision, and it is English. It is scored as a
reported-only diagnostic because real accompanied music is the material the product actually
meets, and synthetic medleys are not.

## Baselines, paired on the same lines

From ledger L48, on this same PJS material, arm A with the stem accepted: **p50 3.69 s**,
worst 4.31 s (`pjs-medley-17`). With the stem rejected and the mix used: p50 14.91 s.

The comparison that counts is paired: arm C and the existing best arm scored on the
**identical line set**, so a line one arm skips cannot flatter either.

## Gate

Scoring absolute error |predicted start − truth onset| over every non-excluded line whose
truth onset exists, with the model and every parameter frozen from the development split:

1. **p50 ≤ 1.0 s on the evaluation split.** Arm A measured 3.69 s on this material; the
   hypothesis predicts a large factor, not a margin. 1.0 s is roughly 3.7× better and still
   4× outside the product's 250 ms, so passing this gate means "the approach is sound and
   worth paying to ship", never "this is shippable".
2. **p90 ≤ 2.5 s on the evaluation split.** CTC forced alignment's known failure mode is a
   cascade: one mis-seated token drags the rest of the song. A good p50 with a broken p90 is
   that failure, so the tail is gated separately and p50 alone cannot carry the arm.
3. **Beats the existing best arm's p90, paired on the identical lines.** An arm that is only
   better on the lines it happens to attempt has not been shown to be better.
4. **No missing predictions on the evaluation split.** Every line gets a start, or the line
   counts as a failure at its truth value rather than being dropped from the statistics.

**All four → PASS**: record in the ledger, and the shippable-model question becomes a real,
costed decision. **Anything else → FAIL**: record in the ledger, and the CTC thread closes
having finally been *measured* rather than abandoned mid-setup — which is the outcome this
project has twice mistaken for a measurement.

These four numbers gate an experiment's verdict, not app behaviour, so CLAUDE.md rule 2 does
not require a ledger line for each. If any of them ever gates shipped behaviour, it does.

## What a PASS would still not establish

- Not shippable: see the licence table.
- Not real music: PJS medleys are unrelated sentences separated by 1.5–3.5 s of silence
  (L48). They are the worst case for line-packing and nothing like J-pop.
- Not the ADR-0003 gate, which needs blind human onsets on two real accompanied songs and
  asks for 250 ms. Neither gate song exists yet.

## Result

_(to be written after the run, pass or fail)_
