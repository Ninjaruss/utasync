/**
 * Direct (non-worker) Whisper ASR loader mirroring the transcription call in
 * src/ai-pipeline/whisper.worker.ts, for running real-model auto-align audits
 * from Node (no browser Worker available here).
 */
import { pipeline, env } from '@huggingface/transformers'

env.allowLocalModels = false
env.useBrowserCache = false

const WHISPER_MODEL = 'Xenova/whisper-small'
const CHUNK_LENGTH_S = 30
const STRIDE_LENGTH_S = 5

const asrPromises = new Map()

// ⚠️ This node harness does NOT match the app's transcription. The app runs
// Whisper at wasm q8 (inferenceBackend.whisperBackend, all tiers), same as our
// default here — yet the app's committed veil transcript aligns at 0.771 vs this
// harness's 0.042 (same model+dtype). The divergence is likely this file's crude
// nearest-neighbor resampleTo16k (no anti-aliasing) degrading the audio. So
// absolute accuracy numbers from here are NOT app-representative; use them only
// for relative/same-harness comparisons, and measure the app in-browser for real
// numbers. (dtype is exposed for experiments but fp16/fp32 don't match the app
// either — the app deliberately uses q8, not WebGPU fp16, for Whisper.)
function getAsr(modelId, dtype = 'q8') {
  const key = `${modelId}@${dtype}`
  if (!asrPromises.has(key)) {
    asrPromises.set(key, pipeline('automatic-speech-recognition', modelId, { dtype }))
  }
  return asrPromises.get(key)
}

function resampleTo16k(data, fromRate) {
  if (fromRate === 16000) return data
  const ratio = fromRate / 16000
  const out = new Float32Array(Math.floor(data.length / ratio))
  // Box-filter (average) downsample — crude anti-aliasing. Nearest-neighbor
  // (the old impl) aliases badly on 44.1k->16k and garbled Whisper's input
  // (veil aligned 0.042 vs the app's 0.771). Averaging each output sample's
  // input window suppresses the high-frequency aliases.
  for (let i = 0; i < out.length; i++) {
    const start = i * ratio
    const end = (i + 1) * ratio
    let sum = 0
    let n = 0
    for (let j = Math.floor(start); j < end && j < data.length; j++) { sum += data[j]; n++ }
    out[i] = n ? sum / n : (data[Math.floor(start)] ?? 0)
  }
  return out
}

/** Same shape as src/ai-pipeline/whisperTranscriber.ts transcribeAudio. */
export async function transcribeAudio(audioData, sampleRate, options = {}) {
  const modelId = options.model ?? WHISPER_MODEL
  const asr = await getAsr(modelId, options.dtype)
  const resampled = resampleTo16k(audioData, sampleRate)
  const totalChunks = Math.max(
    1,
    Math.ceil(resampled.length / ((CHUNK_LENGTH_S - 2 * STRIDE_LENGTH_S) * 16000)),
  )
  let doneChunks = 0
  const timestampMode = options.timestampMode ?? 'word'
  const useWordTimestamps = timestampMode !== 'segment'
  const lang = options.language ?? 'japanese'
  const asrOpts = {
    return_timestamps: useWordTimestamps ? 'word' : true,
    task: 'transcribe',
    chunk_length_s: CHUNK_LENGTH_S,
    stride_length_s: STRIDE_LENGTH_S,
    chunk_callback: () => {
      doneChunks++
      options.onProgress?.(Math.min(100, Math.round((doneChunks / totalChunks) * 100)))
    },
  }
  // For auto-detect, OMIT the language key entirely: transformers.js
  // treats an explicit `language: null` differently from an absent key in its
  // generation-config merge, which can break long-form chunk merging.
  if (lang !== 'auto') asrOpts.language = lang
  return asr(resampled, asrOpts)
}
