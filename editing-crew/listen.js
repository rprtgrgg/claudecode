// The free listener: Whisper on this computer. First use downloads the model; the browser keeps it.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0';
env.allowLocalModels = false; let run;
onmessage = async ({ data: { pcm, lang } }) => { try {
  if (!run) { const gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()), P = {}, progress_callback = e => { if (e.status === 'progress' && e.total) { P[e.file] = [e.loaded, e.total]; const a = Object.values(P).reduce((s, v) => [s[0] + v[0], s[1] + v[1]], [0, 0]); postMessage({ say: `Getting the free listener, one time only: ${Math.round(a[0] / 1e6)} of ${Math.round(a[1] / 1e6)} MB`, p: a[0] / a[1] }) } };
    run = await (gpu ? pipeline('automatic-speech-recognition', 'onnx-community/whisper-large-v3-turbo_timestamped', { device: 'webgpu', dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' }, progress_callback }) : pipeline('automatic-speech-recognition', 'onnx-community/whisper-small_timestamped', { device: 'wasm', dtype: 'q8', progress_callback })) }
  postMessage({ say: 'Listening on this computer' }); const r = await run(pcm, { language: lang || undefined, task: 'transcribe', return_timestamps: 'word', chunk_length_s: 29, stride_length_s: 4 });
  postMessage({ words: r.chunks.map((c, i) => ({ word: c.text, start: c.timestamp[0], end: c.timestamp[1] ?? r.chunks[i + 1]?.timestamp[0] ?? c.timestamp[0] + .3 })), text: r.text }) } catch (e) { postMessage({ error: String(e?.message || e).slice(0, 160) }) } };
