/**
 * Arm C — CTC forced alignment over the known lyrics.
 *
 * Gate and pre-registered split: experiments/phase0/spikes/2026-11-23-arm-c-ctc-forced-alignment.md
 *
 * Unlike arms A and D this never transcribes. It is handed the words and only has to find them:
 * the lyric sheet becomes a hiragana token sequence (kuromoji readings -> wanakana), the audio
 * becomes a CTC posterior, and Viterbi finds the single best monotonic path that emits exactly
 * that sequence. A line's start is the frame its first token lands on.
 *
 * The model is a ceiling only (it states no licence). Nothing but numbers leaves this script:
 * it prints line indices, times and errors, never lyric text (CLAUDE.md rule 6, ADR-0004).
 *
 * Usage:
 *   node experiments/phase0/armC.mjs pjs-medley-01 [--manifest .cache/pjs/manifest.json]
 *   node experiments/phase0/armC.mjs --split development
 *   node experiments/phase0/armC.mjs --split evaluation --out .cache/armc/eval.json
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { hashLyricLine } from '../../scripts/lib/lyricHash.mjs'
import { lineStart as gapAnchoredStart, K, ABS_MIN, RATIO } from './lineStart.mjs'

const MODEL = 'juujika/wav2vec2-japanese-hiragana-onnx'

// --- Frozen parameters. Tuned on medleys 01-06 only; see the spike document. ---
const SAMPLE_RATE = 16000
const STRIDE = 320 // wav2vec2 conv stack: one frame per 320 samples = 20 ms
const CHUNK_SEC = 20
const OVERLAP_SEC = 2

// The pre-registered split. Changing these invalidates the gate.
const DEVELOPMENT = Array.from({ length: 6 }, (_, i) => `pjs-medley-${String(i + 1).padStart(2, '0')}`)
const EVALUATION = Array.from({ length: 11 }, (_, i) => `pjs-medley-${String(i + 7).padStart(2, '0')}`)

// ---------------------------------------------------------------- text -> kana

let tokenizerPromise = null
function kuromojiTokenizer() {
  if (!tokenizerPromise) {
    tokenizerPromise = (async () => {
      const kuromoji = (await import('kuromoji')).default
      const dicPath = join(dirname(new URL(import.meta.resolve('kuromoji')).pathname), '../dict')
      return await new Promise((res, rej) =>
        kuromoji.builder({ dicPath }).build((err, t) => (err ? rej(err) : res(t))),
      )
    })()
  }
  return tokenizerPromise
}

/**
 * A lyric line -> the hiragana the singer sings, as one string.
 *
 * kuromoji gives `reading` in katakana for a word it knows and nothing for one it does not; a
 * word it does not know is usually already kana, so the surface is the fallback. Anything that
 * is still not kana after that (a latin word, a digit, punctuation) is dropped rather than
 * guessed: a token the model's vocabulary cannot represent must not become [UNK] inside the
 * forced path, because the aligner would then have to place a token the audio never contains.
 */
export async function lineToKana(text, wanakana) {
  const tokenizer = await kuromojiTokenizer()
  let out = ''
  for (const t of tokenizer.tokenize(text)) {
    const raw = t.reading && t.reading !== '*' ? t.reading : t.surface_form
    const hira = wanakana.toHiragana(raw, { passRomaji: false })
    for (const ch of hira) if (wanakana.isHiragana(ch) || ch === 'ー') out += ch
  }
  return out
}

// ---------------------------------------------------------------- audio

/** Decode any audio file to mono f32 at 16 kHz via ffmpeg (already a local tool; no new dep). */
export function decodeAudio(path) {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', String(SAMPLE_RATE), '-'],
    { maxBuffer: 1 << 30 },
  )
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4)
}

// ---------------------------------------------------------------- posterior

/**
 * Log-probs for the whole file, computed in overlapping chunks and stitched.
 *
 * CTC is frame-local, so a chunked posterior equals a whole-file one away from the seams. Each
 * chunk therefore contributes only its interior: half the overlap is discarded at each inner
 * edge, which is where the receptive field is truncated.
 */
export async function posterior(audio, { log = () => {} } = {}) {
  const { AutoModelForCTC, Tensor, env } = await import('@huggingface/transformers')
  env.allowLocalModels = false
  const model = await AutoModelForCTC.from_pretrained(MODEL, { dtype: 'fp32' })

  const chunk = CHUNK_SEC * SAMPLE_RATE
  const overlap = OVERLAP_SEC * SAMPLE_RATE
  const step = chunk - overlap
  const frames = []
  let vocab = 0
  // The first absolute frame not yet filled. The conv stack yields slightly fewer frames than
  // slice/STRIDE (its receptive field eats the tail), so a chunk's frame count cannot be assumed:
  // deriving the seam from per-chunk drop counts left a one-frame hole at every boundary. Tracking
  // the next unfilled frame makes the stitch exact whatever T comes back as.
  let nextFrame = 0

  for (let start = 0; start < audio.length; start += step) {
    const end = Math.min(start + chunk, audio.length)
    const slice = audio.subarray(start, end)
    if (slice.length < STRIDE * 2) break
    const { logits } = await model({
      input_values: new Tensor('float32', slice, [1, slice.length]),
    })
    const [, T, V] = logits.dims
    vocab = V
    const data = logits.data
    const frameOffset = Math.round(start / STRIDE)
    // Resume exactly where the previous chunk stopped. No separate head margin: the previous
    // chunk already dropped its tail half of the overlap, so the first frame this chunk owes is
    // nextFrame, and it still carries ~half the overlap of real left context (50 frames = 1 s),
    // far more than the receptive field needs. Imposing a head margin *as well* skipped one frame
    // at every seam and left a hole.
    const dropHead = Math.max(0, nextFrame - frameOffset)
    const dropTail = end >= audio.length ? 0 : Math.round(overlap / 2 / STRIDE)
    for (let t = dropHead; t < T - dropTail; t++) {
      // log_softmax over the vocabulary, in place, numerically stable.
      const row = new Float32Array(V)
      let max = -Infinity
      for (let v = 0; v < V; v++) max = Math.max(max, data[t * V + v])
      let sum = 0
      for (let v = 0; v < V; v++) sum += Math.exp(data[t * V + v] - max)
      const logSum = max + Math.log(sum)
      for (let v = 0; v < V; v++) row[v] = data[t * V + v] - logSum
      frames[frameOffset + t] = row
    }
    nextFrame = Math.max(nextFrame, frameOffset + T - dropTail)
    log(`  frames ${frameOffset + dropHead}..${nextFrame - 1} of ${T} (to ${(end / SAMPLE_RATE).toFixed(1)}s)`)
    if (end >= audio.length) break
  }
  // A gap would silently shift every later time, so refuse rather than interpolate.
  for (let i = 0; i < frames.length; i++) {
    if (!frames[i]) throw new Error(`posterior has a hole at frame ${i}; chunking is wrong`)
  }
  return { frames, vocab }
}

// ---------------------------------------------------------------- forced alignment

/**
 * Viterbi over the standard CTC alignment lattice: the extended sequence interleaves a blank
 * before, between and after the tokens, and a step may stay, advance one, or skip a blank (only
 * when the two tokens it joins differ, which is what forbids collapsing a doubled token).
 *
 * Returns, for each token of `tokens`, the first frame on the best path that emits it.
 */
export function forcedAlign(frames, tokens, blank) {
  const T = frames.length
  const S = tokens.length
  if (S === 0) throw new Error('nothing to align')
  // ext[0,2,4,...] = blank, ext[1,3,5,...] = tokens[i]
  const L = 2 * S + 1
  const ext = new Int32Array(L)
  for (let i = 0; i < S; i++) ext[2 * i + 1] = tokens[i]
  for (let i = 0; i < L; i += 2) ext[i] = blank

  const NEG = -1e30
  let prev = new Float64Array(L).fill(NEG)
  let cur = new Float64Array(L).fill(NEG)
  const back = new Uint8Array(T * L) // 0 stay, 1 from j-1, 2 from j-2

  prev[0] = frames[0][blank]
  if (L > 1) prev[1] = frames[0][ext[1]]

  for (let t = 1; t < T; t++) {
    cur.fill(NEG)
    const f = frames[t]
    // Only positions reachable by t steps can be active; this also keeps the early frames cheap.
    const lo = Math.max(0, L - 2 * (T - t))
    for (let j = lo; j < L; j++) {
      let best = prev[j]
      let from = 0
      if (j > 0 && prev[j - 1] > best) {
        best = prev[j - 1]
        from = 1
      }
      if (j > 1 && ext[j] !== blank && ext[j] !== ext[j - 2] && prev[j - 2] > best) {
        best = prev[j - 2]
        from = 2
      }
      if (best <= NEG) continue
      cur[j] = best + f[ext[j]]
      back[t * L + j] = from
    }
    const swap = prev
    prev = cur
    cur = swap
  }

  // The path must end on the last token or the blank after it.
  let j = prev[L - 1] >= prev[L - 2] ? L - 1 : L - 2
  if (prev[j] <= NEG) throw new Error('no alignment path exists (audio shorter than the text?)')
  const firstFrame = new Int32Array(S).fill(-1)
  for (let t = T - 1; t > 0; t--) {
    if (ext[j] !== blank) firstFrame[(j - 1) / 2] = t
    j -= back[t * L + j]
  }
  if (ext[j] !== blank) firstFrame[(j - 1) / 2] = 0
  return firstFrame
}

// ---------------------------------------------------------------- one song

export async function alignSong(song, { log = () => {} } = {}) {
  const wanakana = await import('wanakana')
  const sheet = readFileSync(song.lyrics, 'utf8').split(/\r?\n/)
  const audio = decodeAudio(song.audio)
  log(`${song.id}: ${(audio.length / SAMPLE_RATE).toFixed(1)}s audio, ${sheet.length} sheet lines`)

  // Non-blank lines in sheet order, each with the kana it contributes.
  const lines = []
  for (let i = 0; i < sheet.length; i++) {
    const text = sheet[i]
    if (!text.trim()) continue
    const kana = await lineToKana(text, wanakana)
    lines.push({ sheetIndex: i, textHash: hashLyricLine(text), kana })
  }

  const { AutoTokenizer, env } = await import('@huggingface/transformers')
  env.allowLocalModels = false
  const tok = await AutoTokenizer.from_pretrained(MODEL)
  const vocabList = tok.model.vocab
  const idOf = new Map(vocabList.map((s, i) => [s, i]))
  const blank = idOf.get('[PAD]')
  const separator = idOf.get('|')

  // One token stream for the whole song, remembering where each line starts in it.
  const tokens = []
  const lineStartAt = []
  for (const line of lines) {
    const ids = [...line.kana].map((c) => idOf.get(c)).filter((x) => x !== undefined)
    if (ids.length === 0) {
      lineStartAt.push(null) // a line with no alignable kana gets no prediction, and says so
      continue
    }
    if (tokens.length > 0 && separator !== undefined) tokens.push(separator)
    lineStartAt.push(tokens.length)
    tokens.push(...ids)
  }
  log(`  ${tokens.length} tokens over ${lines.length} lines`)

  const { frames } = await posterior(audio, { log })
  log(`  posterior ${frames.length} frames (${((frames.length * STRIDE) / SAMPLE_RATE).toFixed(1)}s)`)
  const firstFrame = forcedAlign(frames, tokens, blank)

  return {
    song: song.id,
    model: MODEL,
    audioSeconds: audio.length / SAMPLE_RATE,
    frames: frames.length,
    lines: lines.map((line, k) => ({
      sheetIndex: line.sheetIndex,
      textHash: line.textHash,
      kanaLength: line.kana.length,
      start: lineStartAt[k] === null ? null : (firstFrame[lineStartAt[k]] * STRIDE) / SAMPLE_RATE,
      // Every token's time, which is what the read-out needs: a line's internal spacing is the
      // scale against which a leading gap is judged. Also the diagnostic that told arm C's tail
      // apart from a cascade -- if a line's start is wrong but its later tokens are right, the
      // aligner found the line and the READ-OUT picked the wrong frame.
      tokenTimes:
        lineStartAt[k] === null
          ? null
          : Array.from({ length: (lineStartAt[k + 1] ?? tokens.length) - lineStartAt[k] }, (_, j) =>
              Number((((firstFrame[lineStartAt[k] + j] ?? -1) * STRIDE) / SAMPLE_RATE).toFixed(3)),
            ),
    })),
  }
}

/**
 * Both read-outs of one alignment. `start` stays the baseline (the first token, which is what arm
 * C measured in L51) and `variant` is the gap-anchored one, so the two are paired by construction:
 * same audio, same posterior, same Viterbi path, differing only in which token the start is read
 * from. Nothing else can account for a difference between them.
 */
function withReadouts(result) {
  return {
    ...result,
    lines: result.lines.map((line) => {
      const r = line.tokenTimes ? gapAnchoredStart(line.tokenTimes) : { start: null, flagged: true, dropped: 0 }
      return { ...line, variant: r.start, flagged: r.flagged, dropped: r.dropped }
    }),
  }
}

// ---------------------------------------------------------------- scoring

export function scoreAgainstTruth(result, annotation, field = 'start') {
  const truth = new Map()
  for (const l of annotation.lines) {
    if (!l.excluded && typeof l.onset === 'number') truth.set(l.textHash, l.onset)
  }
  const errors = []
  let missing = 0
  let unmatched = 0
  for (const line of result.lines) {
    if (!truth.has(line.textHash)) {
      unmatched++
      continue
    }
    if (line[field] === null || line[field] === undefined) {
      missing++
      continue
    }
    errors.push({
      sheetIndex: line.sheetIndex,
      error: Math.abs(line[field] - truth.get(line.textHash)),
      truth: truth.get(line.textHash),
      predicted: line[field],
      flagged: !!line.flagged,
      dropped: line.dropped ?? 0,
    })
  }
  return { errors, missing, unmatched, scored: errors.length }
}

export function quantiles(values) {
  if (values.length === 0) return { n: 0, p50: null, p90: null, worst: null, mean: null }
  const s = [...values].sort((a, b) => a - b)
  const at = (q) => s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]
  return {
    n: s.length,
    p50: at(0.5),
    p90: at(0.9),
    worst: s[s.length - 1],
    mean: s.reduce((a, b) => a + b, 0) / s.length,
  }
}

// ---------------------------------------------------------------- cli

function parseArgs(argv) {
  const out = { songs: [], manifest: '.cache/pjs/manifest.json', split: null, out: null, all: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--manifest') out.manifest = argv[++i]
    else if (a === '--split') out.split = argv[++i]
    else if (a === '--out') out.out = argv[++i]
    else if (a === '--all') out.all = true
    else if (!a.startsWith('--')) out.songs.push(a)
  }
  return out
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const manifest = JSON.parse(readFileSync(args.manifest, 'utf8'))
  let ids = args.songs
  if (args.all) ids = manifest.songs.map((s) => s.id)
  else if (args.split === 'development') ids = DEVELOPMENT
  else if (args.split === 'evaluation') ids = EVALUATION
  if (ids.length === 0) throw new Error('name a song, or pass --all / --split development|evaluation')

  const log = (s) => console.error(s)
  const all = []
  for (const id of ids) {
    const song = manifest.songs.find((s) => s.id === id)
    if (!song) throw new Error(`no song ${id} in ${args.manifest}`)
    const annPath = song.reference?.annotationPath
    if (!annPath || !existsSync(annPath)) throw new Error(`no truth annotation for ${id}`)
    const annotation = JSON.parse(readFileSync(annPath, 'utf8'))
    if (annotation.kind !== 'corpus-onsets') throw new Error(`${id}: truth is ${annotation.kind}`)
    if (annotation.audioSha256) {
      const got = createHash('sha256').update(readFileSync(song.audio)).digest('hex')
      if (got !== annotation.audioSha256) {
        throw new Error(`${id}: audio hash differs from the annotation; rebuild audio and truth together`)
      }
    }
    const t0 = Date.now()
    const result = withReadouts(await alignSong(song, { log }))
    const base = scoreAgainstTruth(result, annotation, 'start')
    const vari = scoreAgainstTruth(result, annotation, 'variant')
    const qb = quantiles(base.errors.map((e) => e.error))
    const qv = quantiles(vari.errors.map((e) => e.error))
    all.push({
      ...result,
      seconds: (Date.now() - t0) / 1000,
      baseline: { ...base, quantiles: qb },
      variant: { ...vari, quantiles: qv },
    })
    const f = (x) => (x === null ? ' n/a' : x.toFixed(2).padStart(5))
    log(
      `  -> ${base.scored} lines | baseline p50 ${f(qb.p50)} p90 ${f(qb.p90)} worst ${f(qb.worst)}` +
        ` | variant p50 ${f(qv.p50)} p90 ${f(qv.p90)} worst ${f(qv.worst)}` +
        ` | flagged ${result.lines.filter((l) => l.flagged).length}` +
        ` (${((Date.now() - t0) / 1000).toFixed(0)}s)`,
    )
  }

  const pool = (which) => quantiles(all.flatMap((a) => a[which].errors.map((e) => e.error)))
  const report = {
    model: MODEL,
    split: args.split,
    songs: all.length,
    parameters: { CHUNK_SEC, OVERLAP_SEC, STRIDE, SAMPLE_RATE },
    readout: { K, ABS_MIN, RATIO },
    baseline: {
      pooled: pool('baseline'),
      missing: all.reduce((n, a) => n + a.baseline.missing, 0),
      unmatched: all.reduce((n, a) => n + a.baseline.unmatched, 0),
    },
    variant: {
      pooled: pool('variant'),
      missing: all.reduce((n, a) => n + a.variant.missing, 0),
      unmatched: all.reduce((n, a) => n + a.variant.unmatched, 0),
    },
    flagged: all.reduce((n, a) => n + a.lines.filter((l) => l.flagged).length, 0),
    lines: all.reduce((n, a) => n + a.lines.length, 0),
    perSong: all.map((a) => ({
      song: a.song,
      baseline: a.baseline.quantiles,
      variant: a.variant.quantiles,
      flagged: a.lines.filter((l) => l.flagged).length,
      seconds: a.seconds,
    })),
  }
  if (args.out) {
    mkdirSync(dirname(args.out), { recursive: true })
    writeFileSync(args.out, JSON.stringify({ ...report, detail: all }, null, 2))
    log(`wrote ${args.out}`)
  }
  console.log(JSON.stringify(report, null, 2))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
