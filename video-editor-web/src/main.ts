import { DEFAULT_SETTINGS, type Settings, type Plan, type Word, type FacePoint } from './types';
import { openMedia, decodeAudio, toMono16k, frameSink, type OpenMedia } from './media';
import { detectVoice, type Region } from './vad';
import { trackFace } from './face';
import { transcribe } from './transcribe';
import { buildPlan, keepRanges, isFiller, sourceAt } from './edit';
import { mixAudio, OUT_SR } from './audio';
import { drawFrame, FONT } from './render';
import { exportVideo } from './export';

const BASE = new URL('./', location.href).href;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface State {
  media: OpenMedia | null;
  channels: Float32Array[] | null; sr: number;
  pcm16: Float32Array | null; voiced: Region[];
  face: FacePoint[]; words: Word[]; fixed: Set<number>;
  asrNote: string;
  settings: Settings;
  ranges: { s0: number; s1: number }[] | null;
  disabled: Set<number>;
  plan: Plan | null; mixed: Float32Array[] | null; lufs: number;
  analyzedKey: string;
}
const st: State = {
  media: null, channels: null, sr: 48000, pcm16: null, voiced: [], face: [], words: [], fixed: new Set(), asrNote: '',
  settings: loadSettings(), ranges: null, disabled: new Set(), plan: null, mixed: null, lufs: 0, analyzedKey: '',
};

function loadSettings(): Settings {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('the-settings') || '{}') }; } catch { return { ...DEFAULT_SETTINGS }; }
}
function saveSettings() { try { localStorage.setItem('the-settings', JSON.stringify(st.settings)); } catch { /* private mode */ } }

// ---------- status ----------
function status(msg: string, frac?: number, err = false) {
  const s = $('status'); s.textContent = msg; s.classList.toggle('err', err);
  if (frac !== undefined) $('progress').style.width = `${Math.round(frac * 100)}%`;
}
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ---------- settings UI ----------
function bindSettings() {
  document.querySelectorAll<HTMLElement>('[data-key]').forEach(el => {
    const key = el.dataset.key as keyof Settings;
    if (el.classList.contains('seg')) {
      const sync = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === st.settings[key]));
      el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { (st.settings as any)[key] = b.dataset.v; sync(); changed(); }));
      sync(); return;
    }
    const inp = el as HTMLInputElement;
    if (inp.type === 'checkbox') { inp.checked = !!st.settings[key]; inp.addEventListener('change', () => { (st.settings as any)[key] = inp.checked; changed(key); }); }
    else { inp.value = String(st.settings[key] ?? ''); inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'color' ? 'change' : 'input', () => { (st.settings as any)[key] = inp.value; changed(key); }); }
  });
  const prov = $('provider') as HTMLSelectElement, key = $('apikey') as HTMLInputElement, q = $('quality') as HTMLSelectElement;
  prov.value = localStorage.getItem('the-provider') || 'local'; key.value = localStorage.getItem('the-key') || ''; q.value = localStorage.getItem('the-quality') || 'balanced';
  prov.onchange = () => localStorage.setItem('the-provider', prov.value);
  key.onchange = () => localStorage.setItem('the-key', key.value);
  q.onchange = () => localStorage.setItem('the-quality', q.value);
}

let rebuildTimer = 0;
function changed(key?: string) {
  saveSettings();
  if (!st.plan) return;
  // Language changes need new captions; everything else only re-plans.
  if (key === 'language') { status('Press "Make my video" again to redo the captions in the new language.'); return; }
  if (key === 'pace' || key === 'removeFillers') { st.ranges = null; st.disabled.clear(); }
  clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(() => { replan().catch(e => status(String(e?.message || e), undefined, true)); }, key === 'title' || key === 'name' || key === 'role' || key === 'endText' ? 400 : 50);
}

// ---------- loading ----------
async function loadFile(f: File) {
  stopPlayback();
  status('Opening your video…', 0);
  st.media = await openMedia(f);
  st.channels = null; st.plan = null; st.words = []; st.fixed.clear(); st.ranges = null; st.disabled.clear(); st.analyzedKey = '';
  const i = st.media.info;
  $('fileinfo').textContent = `${f.name}: ${fmt(i.duration)}, ${i.width}×${i.height}${i.hasAudio ? '' : ', no sound'}`;
  ($('go') as HTMLButtonElement).disabled = false;
  $('dl').hidden = true;
  status('Ready. Pick your style, then press "Make my video".', 0);
}

export interface AnalyzeOpts { testWords?: Word[]; skipFace?: boolean }

async function analyze(opts: AnalyzeOpts = {}) {
  const m = st.media; if (!m) return;
  ($('go') as HTMLButtonElement).disabled = true;
  const t0 = performance.now();
  try {
    if (!st.channels) {
      status('Listening to the sound…', 0.02);
      const a = await decodeAudio(m, f => status('Listening to the sound…', 0.02 + 0.1 * f));
      st.channels = a.channels; st.sr = a.sr;
      st.pcm16 = toMono16k(a.channels, a.sr);
      st.voiced = detectVoice(st.pcm16, 16000).regions;
    }
    if (!st.face.length && !opts.skipFace) {
      status('Finding your face…', 0.14);
      st.face = await trackFace(m, BASE, 0.25, f => status('Finding your face…', 0.14 + 0.16 * f));
    }
    const key = st.settings.language + '|' + (localStorage.getItem('the-provider') || 'local') + '|' + (localStorage.getItem('the-quality') || 'balanced');
    if (opts.testWords) { st.words = opts.testWords; st.asrNote = 'test words'; st.analyzedKey = key; }
    else if (st.settings.captions && st.analyzedKey !== key) {
      try {
        const r = await transcribe(st.pcm16!, st.voiced, {
          language: st.settings.language, quality: (localStorage.getItem('the-quality') as any) || 'balanced', base: BASE,
          provider: (localStorage.getItem('the-provider') as any) || 'local', apiKey: localStorage.getItem('the-key') || '',
          onStatus: (msg, f) => status(msg, 0.3 + 0.5 * (f ?? 0)),
        });
        st.words = r.words; st.fixed.clear(); st.asrNote = `Captions by ${r.model}`; st.analyzedKey = key;
      } catch (e: any) {
        console.error(e);
        st.words = []; st.asrNote = 'No captions: ' + (e?.message || e);
        status('Captions could not be made (' + (e?.message || e) + '). Carrying on without them.', 0.8, true);
        await new Promise(r => setTimeout(r, 1500));
      }
    }
    st.ranges = null; st.disabled.clear();
    await replan();
    status(`Done in ${Math.round((performance.now() - t0) / 1000)} s. Press play, fix any caption, then download.`, 1);
  } catch (e: any) {
    console.error(e); status('Something went wrong: ' + (e?.message || e), undefined, true);
  } finally { ($('go') as HTMLButtonElement).disabled = false; }
}

async function replan() {
  const m = st.media; if (!m || !st.channels) return;
  stopPlayback();
  st.ranges ??= keepRanges(st.words, st.voiced, st.settings, m.info.duration);
  st.plan = buildPlan({ src: m.info, words: st.words, voiced: st.voiced, face: st.face, settings: st.settings, disabled: st.disabled, ranges: st.ranges });
  status('Mixing the sound…');
  const mix = await mixAudio(st.plan, st.channels, st.sr);
  st.mixed = mix.channels; st.lufs = mix.lufs;
  ($('play') as HTMLButtonElement).disabled = false; ($('scrub') as HTMLInputElement).disabled = false; ($('export') as HTMLButtonElement).disabled = false;
  $('empty').hidden = true;
  sizeView(); renderPieces(); renderWords(); renderReport();
  playT = Math.min(playT, st.plan.duration);
  await seekPreview(playT);
  status('Ready. Press play to watch it.');
}

// ---------- preview ----------
let previewPlan: Plan | null = null;
function sizeView() {
  const p = st.plan!; const c = $('view') as HTMLCanvasElement;
  const k = 0.5; c.width = Math.round(p.out.w * k); c.height = Math.round(p.out.h * k);
  previewPlan = { ...p, out: { ...p.out, w: c.width, h: c.height } };
}
let audioCtx: AudioContext | null = null, audioNode: AudioBufferSourceNode | null = null;
let playing = false, playStart = 0, playT = 0, raf = 0, playId = 0;
let previewSink: ReturnType<typeof frameSink> | null = null, previewSinkFor: OpenMedia | null = null;
let lastFrame: CanvasImageSource | null = null;
const PREVIEW_W = 540;

function sinkForPreview() {
  if (previewSinkFor !== st.media) { previewSink = frameSink(st.media!, Math.min(PREVIEW_W, st.media!.info.width)); previewSinkFor = st.media; }
  return previewSink!;
}

function stopPlayback() {
  playing = false; playId++; cancelAnimationFrame(raf);
  try { audioNode?.stop(); } catch { /* not started */ } audioNode = null;
  $('play').textContent = '▶ Play';
}

async function seekPreview(t: number) {
  if (!st.plan || !previewPlan) return;
  playT = t;
  const at = sourceAt(st.plan, t);
  const wc = await sinkForPreview().getCanvas(at ? at.s : 0);
  if (wc) { const c = document.createElement('canvas'); c.width = wc.canvas.width; c.height = wc.canvas.height; c.getContext('2d')!.drawImage(wc.canvas, 0, 0); lastFrame = c; }
  paint(t);
}

function paint(t: number) {
  const c = $('view') as HTMLCanvasElement; const ctx = c.getContext('2d')!;
  drawFrame(ctx, previewPlan!, t, lastFrame);
  ($('scrub') as HTMLInputElement).value = String(Math.round(t / st.plan!.duration * 1000));
  $('time').textContent = `${fmt(t)} / ${fmt(st.plan!.duration)}`;
  highlightWord(t);
}

async function play() {
  if (!st.plan || !st.mixed) return;
  if (playing) { stopPlayback(); return; }
  audioCtx ??= new AudioContext({ sampleRate: OUT_SR });
  await audioCtx.resume();
  const plan = st.plan;
  if (playT >= plan.duration - 0.05) playT = 0;
  const buf = audioCtx.createBuffer(2, st.mixed[0].length, OUT_SR);
  buf.copyToChannel(st.mixed[0] as Float32Array<ArrayBuffer>, 0); buf.copyToChannel(st.mixed[1] as Float32Array<ArrayBuffer>, 1);
  audioNode = audioCtx.createBufferSource(); audioNode.buffer = buf; audioNode.connect(audioCtx.destination);
  const from = playT;
  playStart = audioCtx.currentTime + 0.15 - from;
  audioNode.start(audioCtx.currentTime + 0.15, from);
  playing = true; $('play').textContent = '❚❚ Pause';
  const id = ++playId;
  // Frames come from the decoder in order; draw each one when the sound reaches it, skip if late.
  const fps = 30, times: number[] = [], src: number[] = [];
  let last = -1;
  for (let t = from; t < plan.duration; t += 1 / fps) { times.push(t); const a = sourceAt(plan, t); let s = a ? a.s : 0; if (s < last) s = last; src.push(s); last = s; }
  const sink = sinkForPreview();
  let i = 0;
  const now = () => audioCtx!.currentTime - playStart;
  for await (const wc of sink.canvasesAtTimestamps(src)) {
    if (id !== playId) return;
    const t = times[i++];
    if (now() > t + 1 / fps) continue; // running late: skip this frame
    while (now() < t) { await new Promise(r => requestAnimationFrame(() => r(null))); if (id !== playId) return; }
    if (wc) lastFrame = wc.canvas as any;
    playT = t; paint(t);
  }
  if (id === playId) { stopPlayback(); playT = plan.duration; paint(playT); }
}

// ---------- pieces (simple timeline) ----------
function renderPieces() {
  const box = $('pieces'); box.innerHTML = '';
  const m = st.media!, r = st.ranges!;
  let last = 0;
  r.forEach((p, i) => {
    if (p.s0 - last > 0.01) { const g = document.createElement('div'); g.className = 'gap'; g.style.flex = String(p.s0 - last); box.appendChild(g); }
    const d = document.createElement('div');
    d.style.flex = String(p.s1 - p.s0); d.className = st.disabled.has(i) ? 'off' : '';
    const said = st.words.filter(w => (w.s0 + w.s1) / 2 >= p.s0 && (w.s0 + w.s1) / 2 <= p.s1).map(w => w.text).join(' ');
    d.title = `${fmt(p.s0)}: ${said || '(no words)'}\nClick to ${st.disabled.has(i) ? 'bring this piece back' : 'cut this piece'}`;
    d.onclick = () => { if (st.disabled.has(i)) st.disabled.delete(i); else st.disabled.add(i); replan(); };
    box.appendChild(d); last = p.s1;
  });
  if (m.info.duration - last > 0.01) { const g = document.createElement('div'); g.className = 'gap'; g.style.flex = String(m.info.duration - last); box.appendChild(g); }
}

// ---------- captions list ----------
function renderWords() {
  const box = $('words'); box.innerHTML = '';
  if (!st.words.length) { box.innerHTML = `<div class="small">${st.settings.captions ? (st.asrNote || 'No words found.') : 'Captions are off.'}</div>`; return; }
  const plan = st.plan!;
  let line: HTMLElement | null = null, lastEnd = -1;
  st.words.forEach((w, i) => {
    if (!line || w.s0 - lastEnd > 0.6 || /[.!?]$/.test(st.words[i - 1]?.text || '')) {
      line = document.createElement('span'); line.className = 'g';
      const ts = document.createElement('span'); ts.className = 't'; ts.textContent = fmt(w.s0);
      ts.onclick = () => { const o = plan.parts.find(p => p.enabled && w.s0 <= p.s1); if (o) seekPreview(o.t0 + Math.max(0, w.s0 - o.s0)); };
      line.appendChild(ts); box.appendChild(line);
    }
    const s = document.createElement('span'); s.className = 'w'; s.textContent = w.text; s.dataset.i = String(i);
    const mid = (w.s0 + w.s1) / 2;
    const kept = plan.parts.some(p => p.enabled && mid >= p.s0 && mid <= p.s1);
    if (!kept || (st.settings.removeFillers && isFiller(w.text))) s.classList.add('cut');
    if (st.fixed.has(i)) s.classList.add('fixed');
    s.onclick = () => fixWord(i);
    line!.appendChild(s); line!.appendChild(document.createTextNode(' ')); lastEnd = w.s1;
  });
}
function fixWord(i: number) {
  const w = st.words[i];
  const v = prompt('Correct this caption word (leave empty to remove it from the captions):', w.text);
  if (v === null) return;
  if (v.trim() === '') { st.words.splice(i, 1); }
  else {
    // A fix can be several words; they share the original word's time.
    const parts = v.trim().split(/\s+/); const d = (w.s1 - w.s0) / parts.length;
    st.words.splice(i, 1, ...parts.map((p, k) => ({ text: p, s0: w.s0 + k * d, s1: w.s0 + (k + 1) * d })));
    for (let k = 0; k < parts.length; k++) st.fixed.add(i + k);
  }
  replan();
}
let lastHi = -1;
function highlightWord(t: number) {
  if (!st.plan) return;
  const at = sourceAt(st.plan, t); if (!at) return;
  const i = st.words.findIndex(w => at.s >= w.s0 && at.s < w.s1);
  if (i === lastHi) return;
  document.querySelector('#words span.w.cur')?.classList.remove('cur');
  if (i >= 0) document.querySelector(`#words span.w[data-i="${i}"]`)?.classList.add('cur');
  lastHi = i;
}

function renderReport() {
  const p = st.plan!, m = st.media!;
  const cuts = p.parts.filter(x => x.enabled).length - 1;
  $('report').textContent =
    `From ${fmt(m.info.duration)} to ${fmt(p.duration)} (${cuts} cuts).\n` +
    `${st.face.length ? 'Face found, zooms aim at it.' : 'No face found, zooms aim at the middle.'}\n` +
    `${p.captions.length} caption lines, ${p.pops.length} pop-up words, ${p.sfx.length} sound effects.\n` +
    `Voice level ${p ? st.lufs.toFixed(1) : ''} LUFS.\n${st.asrNote}`;
}

// ---------- export ----------
let exporting = false;
async function doExport() {
  if (!st.media || !st.plan || !st.mixed || exporting) return;
  stopPlayback(); exporting = true; ($('export') as HTMLButtonElement).disabled = true; ($('go') as HTMLButtonElement).disabled = true;
  try {
    const blob = await exportVideo(st.media, st.plan, st.mixed, (f, msg) => status(msg, f));
    const a = $('dl') as HTMLAnchorElement;
    if (a.href) URL.revokeObjectURL(a.href);
    a.href = URL.createObjectURL(blob); a.download = st.media.info.name.replace(/\.[^.]+$/, '') + '-edited.mp4';
    a.textContent = `Save the video (${(blob.size / 1e6).toFixed(1)} MB)`; a.hidden = false;
    (window as any).__lastExport = blob;
    status('Your video is ready. Press the green button to save it.', 1);
    a.click();
  } catch (e: any) { console.error(e); status('Export failed: ' + (e?.message || e), undefined, true); }
  finally { exporting = false; ($('export') as HTMLButtonElement).disabled = false; ($('go') as HTMLButtonElement).disabled = false; }
}

// ---------- wiring ----------
async function loadFonts() {
  for (const w of ['800', '900']) {
    try { const f = new FontFace('Montserrat', `url(${BASE}fonts/montserrat-latin-${w}-normal.woff2)`, { weight: w }); await f.load(); document.fonts.add(f); } catch (e) { console.warn('font', e); }
  }
}

function init() {
  bindSettings();
  const drop = $('drop'), file = $('file') as HTMLInputElement;
  file.addEventListener('change', () => { if (file.files?.[0]) loadFile(file.files[0]).catch(e => status(String(e?.message || e), undefined, true)); });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', () => drop.classList.remove('over'));
  $('go').onclick = () => analyze();
  $('play').onclick = () => play();
  $('export').onclick = () => doExport();
  const scrub = $('scrub') as HTMLInputElement;
  scrub.oninput = () => { if (!st.plan) return; stopPlayback(); seekPreview(Number(scrub.value) / 1000 * st.plan.duration); };
  document.addEventListener('keydown', e => { if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'INPUT') { e.preventDefault(); play(); } });
  if (!('VideoEncoder' in window)) status('This browser can\'t make videos. Please use Chrome or Edge on a computer.', undefined, true);
  loadFonts();
}
init();

// Hooks for automated tests.
(window as any).__ve = {
  st, analyze, replan, loadFile, doExport, drawFrame, FONT,
  async debugFrame(s: number, w = 320) {
    const sink = frameSink(st.media!, w); const wc = await sink.getCanvas(s);
    const c = wc!.canvas as any; const blob = c.convertToBlob ? await c.convertToBlob() : await new Promise<Blob>(r => c.toBlob(r));
    const u8 = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
    return { w: c.width, h: c.height, png: btoa(bin), face: st.face.filter(f => Math.abs(f.s - s) < 0.3) };
  },
  async frameAt(t: number) {
    const at = sourceAt(st.plan!, t); const sink = frameSink(st.media!); const wc = await sink.getCanvas(at ? at.s : 0); return wc?.canvas ?? null;
  },
  async exportBlob() { await doExport(); return (window as any).__lastExport as Blob; },
};
