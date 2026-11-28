# How many taps would the PWA's draft actually cost you?

**Written before any run (rule 3). Time box: one day.**

## The question

With per-line tap-to-fix built (PR #80), L70's effort gate passes at either tolerance, so
an aligner's draft is worth having **if the draft is any good**. ADR-0007 already records
the route that needs no new code: prepare in the PWA, export `.lrc`, import on Android.

Nobody has measured what that route hands you. The PWA's pipeline is **not** arm D — it
is the older transcription-and-alignment stack with a dozen rounds of tuning behind it,
and the ledger's numbers for it are in different units on different songs.

So: **how many lines would you have to tap after importing its draft?**

## Method

`scripts/e2e-align.mjs`, which already exists and runs the **real** pipeline fresh in Node
— the same code the browser runs, minus the Worker and WebGPU wrapping. Deliberately not
`audit-corpus.mjs`: L32/L33 measured that stored transcripts flatter the live pipeline
badly (guitar p90 2.29 s stored against 10.73 s live), and CLAUDE.md rule 1 forbids
benchmarking against them.

Corpus: the five songs with a version-matching LRCLIB record and local audio — the same
five L62 used. Lyrics and truth are rebuilt from that record into `.cache/`, never the
repository (rule 6).

**The deciding frame is ABSOLUTE error**, per the instrument's own documentation: a
constant whole-song lag is exactly what the listener hears and exactly what they would
have to tap out. The residual frame is printed as a diagnostic and decides nothing.

## The gate

The draft is worth shipping as a route only if it turns "a bunch of work" into "a few
taps":

1. **≤ 10% of lines** are more than **1.0 s** from truth, on **≥ 4 of 5** songs — on a
   48-line song that is five taps, which is recognisably a few; and
2. **no song** is worse than **25%**, because a route that is excellent four times and
   hopeless the fifth cannot be offered without a way to tell which you got, and L63
   measured that there is none.

Both numbers are argued from the complaint — "someone has to do a bunch of work" — and
not from any result; neither has been looked at for this pipeline on these songs.

Also reported, deciding nothing: the same counts at 2.0 s, the median and p90 error, and
the wall-clock cost of producing the draft, since a route that takes longer than the song
is its own kind of work.

## Limits, stated before the run

- Five songs, one library, one pipeline configuration (the app's default mode).
- A catalogue LRC is a reference, not truth (L39, L62): it carries its own error.
- Node runs the same model on CPU where the browser uses WebGPU. The arithmetic is the
  same; the wall-clock is not, and only the wall-clock figure is affected.
- The lyric text handed to the aligner comes from the same record as the truth, which is
  the best case for text matching — a user pasting lyrics from elsewhere may do worse.
