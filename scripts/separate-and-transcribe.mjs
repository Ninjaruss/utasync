/**
 * Vocal-separate an audio file (MDX-Net Kim_Vocal_2, the app's model) and then
 * transcribe the isolated vocals — from Node, no browser. Produces the same
 * {chunks:[{text,timestamp}]} fixture format as scripts/transcribe-file.mjs, so
 * a vocal-separated transcript can be scored against LRC truth alongside the
 * mixed-audio one (honest-truth.test.ts) to prove the isolate-vocals nudge.
 *
 * A faithful port of src/ai-pipeline/demucs.worker.ts: same STFT/ISTFT (fft.ts),
 * same params, same overlap-add — only the ONNX session runs on onnxruntime-web's
 * wasm backend (webgpu is browser-only) instead of in a Worker.
 *
 *   npx tsx scripts/separate-and-transcribe.mjs public/e2e/stranger.mp3 \
 *     --language japanese --mode segment --out tests/ai-pipeline/fixtures/stranger-than-heaven/transcript.segment.vocals.json
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as ort from 'onnxruntime-web'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const arg = (flag, dflt) => { const i = process.argv.indexOf(flag); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt }

// MDX-Net Kim_Vocal_2 params — must match demucs.worker.ts exactly.
const SAMPLE_RATE = 44100, N_FFT = 7680, HOP = 1024, DIM_F = 3072, DIM_T = 256
const OVERLAP = 0.75, STEP = Math.round(DIM_T * (1 - OVERLAP))

function resample(audio, fromRate, toRate) {
  if (fromRate === toRate) return audio
  const ratio = fromRate / toRate
  const outLen = Math.round(audio.length / ratio)
  const out = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio, lo = Math.floor(pos), hi = Math.min(lo + 1, audio.length - 1)
    out[i] = audio[lo] * (1 - (pos - lo)) + audio[hi] * (pos - lo)
  }
  return out
}

async function separateVocals(audioData, sampleRate, modelPath, fft) {
  const { hannWindow, stft, istft } = fft
  const session = await ort.InferenceSession.create(new Uint8Array(readFileSync(modelPath)), {
    executionProviders: ['wasm'],
  })
  const audio = resample(audioData, sampleRate, SAMPLE_RATE)
  const origLen = audio.length
  const win = hannWindow(N_FFT)
  const spec = stft(audio, N_FFT, HOP, win)
  const totalFrames = spec.frames

  const acc = Array.from({ length: 4 }, () => Array.from({ length: DIM_F }, () => new Float32Array(totalFrames)))
  const weights = new Float32Array(totalFrames)
  const nChunks = Math.max(1, Math.ceil((totalFrames - DIM_T) / STEP) + 1)
  const inputData = new Float32Array(4 * DIM_F * DIM_T)

  for (let c = 0; c < nChunks; c++) {
    const tStart = c * STEP
    for (let f = 0; f < DIM_F; f++) {
      const binRe = spec.real[f], binIm = spec.imag[f]
      for (let t = 0; t < DIM_T; t++) {
        const srcT = tStart + t
        const re = srcT < totalFrames ? (binRe[srcT] ?? 0) : 0
        const im = srcT < totalFrames ? (binIm[srcT] ?? 0) : 0
        inputData[(0 * DIM_F + f) * DIM_T + t] = re
        inputData[(1 * DIM_F + f) * DIM_T + t] = im
        inputData[(2 * DIM_F + f) * DIM_T + t] = re
        inputData[(3 * DIM_F + f) * DIM_T + t] = im
      }
    }
    const results = await session.run({ input: new ort.Tensor('float32', inputData, [1, 4, DIM_F, DIM_T]) })
    const out = (results['output'] ?? results[Object.keys(results)[0]]).data
    for (let ch = 0; ch < 4; ch++) {
      for (let f = 0; f < DIM_F; f++) {
        for (let t = 0; t < DIM_T; t++) {
          const dstT = tStart + t
          if (dstT >= totalFrames) break
          acc[ch][f][dstT] += out[(ch * DIM_F + f) * DIM_T + t]
        }
      }
    }
    for (let t = 0; t < DIM_T; t++) { const dstT = tStart + t; if (dstT < totalFrames) weights[dstT]++ }
    if (c % 10 === 0 || c === nChunks - 1) process.stdout.write(`\r  separating ${Math.round((c / nChunks) * 100)}% (chunk ${c + 1}/${nChunks})`)
  }
  process.stdout.write('\n')

  for (let ch = 0; ch < 4; ch++)
    for (let f = 0; f < DIM_F; f++)
      for (let t = 0; t < totalFrames; t++) acc[ch][f][t] /= weights[t] || 1

  const nBins = Math.floor(N_FFT / 2) + 1
  const vRe = Array.from({ length: nBins }, (_, f) => {
    const row = new Float32Array(totalFrames)
    if (f < DIM_F) for (let t = 0; t < totalFrames; t++) row[t] = (acc[0][f][t] + acc[2][f][t]) * 0.5
    return row
  })
  const vIm = Array.from({ length: nBins }, (_, f) => {
    const row = new Float32Array(totalFrames)
    if (f < DIM_F) for (let t = 0; t < totalFrames; t++) row[t] = (acc[1][f][t] + acc[3][f][t]) * 0.5
    return row
  })
  return istft(vRe, vIm, N_FFT, HOP, win, origLen)
}

function normalizeChunks(result) {
  if (Array.isArray(result?.chunks)) {
    return result.chunks.map((c) => ({ text: c.text, timestamp: c.timestamp }))
      .filter((c) => c.text && Array.isArray(c.timestamp) && c.timestamp.length === 2)
  }
  return []
}

async function main() {
  const input = process.argv[2]
  if (!input || input.startsWith('--')) {
    console.error('Usage: npx tsx scripts/separate-and-transcribe.mjs <audio.mp3> [--language japanese|english|auto] [--mode word|segment] [--out path.json]')
    process.exit(1)
  }
  const language = arg('--language', 'japanese')
  const mode = arg('--mode', 'segment')
  const dtype = arg('--dtype', 'q8') // 'fp32' approximates the app's WebGPU fp16
  const out = arg('--out', `${input}.vocals.${mode}.${language}.json`)
  const modelPath = join(root, 'public/models/Kim_Vocal_2.onnx')

  const { decodeMp3ToMono } = await import(pathToFileURL(join(root, 'scripts/lib/nodeAudio.mjs')).href)
  const fft = await import(pathToFileURL(join(root, 'src/ai-pipeline/fft.ts')).href)
  const { transcribeAudio } = await import(pathToFileURL(join(root, 'scripts/lib/nodeWhisper.mjs')).href)

  // Separation is deterministic and slow (~11 min/song on wasm); cache the
  // isolated-vocals PCM next to the input so a second language pass on the SAME
  // audio (the two-pass ja+en app path) reuses it instead of re-separating.
  const cachePath = `${input}.vocals44k.f32`
  let vocals
  if (existsSync(cachePath)) {
    console.log(`reusing cached separated vocals: ${cachePath}`)
    vocals = new Float32Array(readFileSync(cachePath).buffer)
  } else {
    console.log(`decoding ${input}...`)
    const { data, sampleRate } = await decodeMp3ToMono(input)
    console.log(`separating vocals (Kim_Vocal_2, wasm) — ${(data.length / sampleRate).toFixed(0)}s of audio...`)
    vocals = await separateVocals(data, sampleRate, modelPath, fft)
    writeFileSync(cachePath, Buffer.from(vocals.buffer))
    console.log(`cached separated vocals -> ${cachePath}`)
  }
  console.log(`transcribing isolated vocals (${mode}, ${language})...`)
  const result = await transcribeAudio(vocals, SAMPLE_RATE, { language, timestampMode: mode, dtype, onProgress: (p) => process.stdout.write(`\r  ${p}%`) })
  process.stdout.write('\n')
  const chunks = normalizeChunks(result)
  writeFileSync(out, JSON.stringify({ chunks }, null, 1))
  console.log(`wrote ${chunks.length} chunks -> ${out}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
