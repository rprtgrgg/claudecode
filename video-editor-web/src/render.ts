// Draws one output frame: the framed video, then captions and motion graphics on top.
import type { Plan, CaptionGroup, Pop } from './types';
import { sourceAt } from './edit';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export const FONT = 'Montserrat, "Arial Black", Arial, sans-serif';

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const easeInOut = (x: number) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const backOut = (x: number, s = 1.9) => { x = clamp(x) - 1; return 1 + (s + 1) * x * x * x + s * x * x; };

export function popBump(plan: Plan, t: number): number {
  let b = 0;
  for (const p of plan.pops) {
    if (t < p.t0 || t > p.t1) continue;
    const u = (t - p.t0);
    b = Math.max(b, u < 0.18 ? easeOut(u / 0.18) : 1 - easeInOut((u - 0.18) / (p.t1 - p.t0 - 0.18)));
  }
  return plan.settings.zooms === 'off' ? 0 : b * (plan.settings.zooms === 'punchy' ? 0.06 : 0.03);
}

/** Where to take the picture from in the upright source frame. */
export function cropFor(plan: Plan, t: number) {
  const at = sourceAt(plan, t);
  const { width: Ws, height: Hs } = plan.src; const { w: W, h: H } = plan.out;
  const cover = Math.max(W / Ws, H / Hs);
  let zoom = 1, cx = plan.baseCx, cy = plan.baseCy, s = 0;
  if (at) {
    const p = at.part; s = at.s;
    const prog = p.s1 > p.s0 ? clamp((at.s - p.s0) / (p.s1 - p.s0)) : 0;
    zoom = p.zoom * (1 + p.push * prog) * (1 + popBump(plan, t));
    cx = p.zoom > 1.01 ? p.cx : plan.baseCx; cy = p.zoom > 1.01 ? p.cy : plan.baseCy;
  }
  if (plan.endCard && t >= plan.endCard.t0) zoom *= 1 + 0.06 * easeInOut((t - plan.endCard.t0) / (plan.endCard.t1 - plan.endCard.t0));
  const eye = H > W ? 0.42 : 0.45;
  if (fitsInside(plan)) {
    // Very different shape (e.g. phone video in a wide frame): show it whole in the middle over a blurred copy.
    const k = Math.min(W / Ws, H / Hs), dw = Ws * k, dh = Hs * k;
    const cw = Ws / zoom, ch = Hs / zoom;
    const x0 = clamp(cx * Ws - cw / 2, 0, Ws - cw), y0 = clamp(cy * Hs - ch * eye, 0, Hs - ch);
    return { s, sx: x0, sy: y0, sw: cw, sh: ch, dx: (W - dw) / 2, dy: (H - dh) / 2, dw, dh };
  }
  const S = cover * zoom; const cw = W / S, ch = H / S;
  // Face centre sits a little above the middle; eyes near the upper third.
  const x0 = clamp(cx * Ws - cw / 2, 0, Math.max(0, Ws - cw));
  const y0 = clamp(cy * Hs - ch * eye, 0, Math.max(0, Hs - ch));
  return { s, sx: x0, sy: y0, sw: Math.min(cw, Ws), sh: Math.min(ch, Hs), dx: 0, dy: 0, dw: W, dh: H };
}

export function fitsInside(plan: Plan): boolean {
  const a = plan.src.width / plan.src.height, b = plan.out.w / plan.out.h;
  return Math.max(a / b, b / a) > 1.3;
}

export function faceBottom(plan: Plan, t: number): number {
  const c = cropFor(plan, t); const { w: W, h: H } = plan.out;
  const at = sourceAt(plan, t);
  const p = at?.part; const cy = p && p.zoom > 1.01 ? p.cy : plan.baseCy;
  // The centre is near the nose; the chin is about 0.75 face-widths below it.
  const yBottomSrc = cy * plan.src.height + plan.faceSize * plan.src.width * 0.9;
  return c.dy + (yBottomSrc - c.sy) / c.sh * c.dh;
}

let blurCanvas: OffscreenCanvas | null = null, blurCtx: OffscreenCanvasRenderingContext2D | null = null;
let gradeCanvas: OffscreenCanvas | null = null, gradeCtx: OffscreenCanvasRenderingContext2D | null = null;
let vignette: { w: number; h: number; c: OffscreenCanvas } | null = null;

export function drawFrame(ctx: Ctx, plan: Plan, t: number, frame: CanvasImageSource | null) {
  const { w: W, h: H } = plan.out;
  ctx.save();
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (frame) {
    const c0 = cropFor(plan, t);
    // The frame may be a smaller copy of the source (preview): scale the crop to it.
    const fw = (frame as any).videoWidth || (frame as any).width || plan.src.width; const k = fw / plan.src.width;
    const c = { sx: c0.sx * k, sy: c0.sy * k, sw: c0.sw * k, sh: c0.sh * k };
    if (c0.dw < W - 1 || c0.dh < H - 1) {
      // Blurred, darkened background from a tiny copy of the frame.
      const fh = (frame as any).videoHeight || (frame as any).height; const ar = fw / fh;
      const bw = 160, bh = Math.round(160 / ar);
      if (!blurCanvas || blurCanvas.height !== bh) { blurCanvas = new OffscreenCanvas(bw, bh); blurCtx = blurCanvas.getContext('2d')!; }
      blurCtx!.filter = 'blur(4px) saturate(1.2)';
      blurCtx!.drawImage(frame, -8, -8, bw + 16, bh + 16);
      const cover = Math.max(W / bw, H / bh);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(blurCanvas, 0, 0, bw, bh, (W - bw * cover) / 2, (H - bh * cover) / 2, bw * cover, bh * cover);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, W, H);
    }
    // Colour grade at the crop's own size (cheaper than grading the full output).
    const gw = Math.max(1, Math.ceil(c.sw)), gh = Math.max(1, Math.ceil(c.sh));
    if (!gradeCanvas || gradeCanvas.width !== gw || gradeCanvas.height !== gh) { gradeCanvas = new OffscreenCanvas(gw, gh); gradeCtx = gradeCanvas.getContext('2d', { alpha: false })!; }
    gradeCtx!.filter = (globalThis as any).__nf ? 'none' : 'contrast(1.06) saturate(1.14) brightness(1.02)';
    gradeCtx!.drawImage(frame, c.sx, c.sy, c.sw, c.sh, 0, 0, gw, gh);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(gradeCanvas, 0, 0, gw, gh, c0.dx, c0.dy, c0.dw, c0.dh);
  }
  ctx.restore();
  drawOverlays(ctx, plan, t);
}

export function drawOverlays(ctx: Ctx, plan: Plan, t: number) {
  const { w: W, h: H } = plan.out; const S = plan.settings;
  const u = Math.min(W, H) / 1080; // scale unit
  // Soft vignette for depth (drawn once per size, then reused).
  if (!vignette || vignette.w !== W || vignette.h !== H) {
    const c = new OffscreenCanvas(W, H); const v = c.getContext('2d')!;
    const vg = v.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    v.fillStyle = vg; v.fillRect(0, 0, W, H); vignette = { w: W, h: H, c };
  }
  ctx.drawImage(vignette.c, 0, 0);

  const inEnd = plan.endCard && t >= plan.endCard.t0;
  if (S.captions && !inEnd) {
    const g = plan.captions.find(c => t >= c.t0 && t < c.t1);
    if (g) drawCaption(ctx, plan, g, t, u);
  }
  for (const p of plan.pops) if (t >= p.t0 && t < p.t1) drawPop(ctx, plan, p, t, u);
  if (plan.title && t >= plan.title.t0 && t < plan.title.t1) drawTitle(ctx, plan, t, u);
  if (plan.nameTag && t >= plan.nameTag.t0 && t < plan.nameTag.t1) drawNameTag(ctx, plan, t, u);
  if (S.progressBar && !inEnd) {
    const end = plan.endCard ? plan.endCard.t0 : plan.duration;
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(0, 0, W, 9 * u);
    ctx.fillStyle = S.accent; ctx.fillRect(0, 0, W * clamp(t / end), 9 * u);
  }
  if (inEnd) drawEndCard(ctx, plan, t, u);
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function wrapLines(ctx: Ctx, words: string[], maxW: number): number[][] {
  const lines: number[][] = []; let cur: number[] = [];
  for (let i = 0; i < words.length; i++) {
    const test = [...cur, i].map(k => words[k]).join(' ');
    if (cur.length && ctx.measureText(test).width > maxW) { lines.push(cur); cur = [i]; } else cur.push(i);
  }
  if (cur.length) lines.push(cur);
  return lines;
}

function drawCaption(ctx: Ctx, plan: Plan, g: CaptionGroup, t: number, u: number) {
  const { w: W, h: H } = plan.out; const S = plan.settings; const look = S.look;
  const upper = look === 'bold';
  const size = (look === 'bold' ? 86 : look === 'clean' ? 72 : 62) * u * (W > H ? 0.8 : 1);
  ctx.save();
  ctx.font = `${look === 'minimal' ? 800 : 900} ${size}px ${FONT}`;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const texts = g.words.map(w => upper ? w.text.toUpperCase() : w.text);
  const space = ctx.measureText(' ').width;
  // Keep inside the part of the screen that TikTok, Reels and Shorts leave clear (their buttons and
  // description cover the bottom third and the right edge).
  const lines = wrapLines(ctx, texts, W * (H > W ? 0.78 : 0.88));
  const lineH = size * 1.12;
  // Below the chin when there is room, never lower than the app buttons on Reels/TikTok.
  const block = lines.length * lineH;
  const fb = faceBottom(plan, t) + 40 * u + block / 2;
  const cy = H > W
    ? Math.min(H * 0.655 - block / 2 + lineH / 2, Math.max(H * 0.5, fb))
    : Math.min(H * 0.86 - block / 2 + lineH / 2, Math.max(H * 0.78, fb));
  const appear = t - g.t0;
  const scale = look === 'minimal' ? 1 : 0.8 + 0.2 * backOut(appear / 0.16, 2.2);
  ctx.globalAlpha = clamp(appear / 0.07);
  ctx.translate(W / 2, cy); ctx.scale(scale, scale); ctx.translate(-W / 2, -cy);
  const top = cy - (lines.length - 1) * lineH / 2;
  if (look === 'clean') {
    // One rounded box behind all lines.
    const widths = lines.map(l => ctx.measureText(l.map(k => texts[k]).join(' ')).width);
    const bw = Math.max(...widths) + 56 * u, bh = lines.length * lineH + 28 * u;
    ctx.fillStyle = 'rgba(12,12,16,0.72)'; roundRect(ctx, W / 2 - bw / 2, cy - bh / 2, bw, bh, 22 * u); ctx.fill();
  }
  lines.forEach((line, li) => {
    const y = top + li * lineH;
    const lw = ctx.measureText(line.map(k => texts[k]).join(' ')).width;
    let x = W / 2 - lw / 2;
    for (const k of line) {
      const w = g.words[k]; const txt = texts[k]; const ww = ctx.measureText(txt).width;
      const active = t >= w.t0 - 0.02 && t < Math.max(w.t1, w.t0 + 0.12);
      const spoken = t >= w.t0 - 0.02;
      ctx.save();
      if (look === 'bold') {
        const bump = active ? 1 + 0.1 * (1 - clamp((t - w.t0) / 0.15)) + 0.04 : 1;
        ctx.translate(x + ww / 2, y); ctx.scale(bump, bump); ctx.translate(-(x + ww / 2), -y);
        if (active) { // highlight box behind the word being said
          ctx.fillStyle = S.accent; roundRect(ctx, x - 12 * u, y - size * 0.58, ww + 24 * u, size * 1.14, 16 * u); ctx.fill();
        }
        ctx.lineJoin = 'round'; ctx.miterLimit = 2;
        ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18 * u; ctx.shadowOffsetY = 6 * u;
        ctx.lineWidth = 15 * u; ctx.strokeStyle = '#000'; if (!active) ctx.strokeText(txt, x, y);
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = active ? '#111' : w.strong ? S.accent : '#fff';
        ctx.fillText(txt, x, y);
      } else if (look === 'clean') {
        ctx.fillStyle = active || w.strong && spoken ? S.accent : spoken ? '#fff' : 'rgba(255,255,255,0.62)';
        ctx.fillText(txt, x, y);
      } else {
        ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 14 * u; ctx.shadowOffsetY = 3 * u;
        ctx.lineJoin = 'round'; ctx.lineWidth = 6 * u; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeText(txt, x, y);
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = active ? S.accent : '#fff'; ctx.fillText(txt, x, y);
      }
      ctx.restore();
      x += ww + space;
    }
  });
  ctx.restore();
}

function star(ctx: Ctx, cx: number, cy: number, r1: number, r2: number, n: number, rot: number) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = rot + i * Math.PI / n;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

/** Top of the head (hair) in output pixels. */
function headTop(plan: Plan, t: number): number {
  const c = cropFor(plan, t); const { h: H } = plan.out;
  const at = sourceAt(plan, t); const p = at?.part; const cy = p && p.zoom > 1.01 ? p.cy : plan.baseCy;
  const y = cy * plan.src.height - plan.faceSize * plan.src.width * 0.95;
  return c.dy + (y - c.sy) / c.sh * c.dh;
}

function drawPop(ctx: Ctx, plan: Plan, p: Pop, t: number, u: number) {
  const { w: W, h: H } = plan.out; const S = plan.settings;
  const a = t - p.t0, life = p.t1 - p.t0;
  const out = clamp((p.t1 - t) / 0.14);
  const sc = backOut(a / 0.22, 2.6) * (0.85 + 0.15 * out) * (out > 0 ? 1 : 0);
  const tilt = (p.side ? 1 : -1) * 0.06;
  const big = p.kind === 'number' && p.text.length <= 4;
  const size = (big ? 150 : p.text.length <= 7 ? 104 : 84) * u;
  ctx.save();
  ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = Math.min(ctx.measureText(p.text).width, W * 0.7);
  const bw = tw + (big ? 90 : 70) * u, bh = size * 1.3;
  // Sit in the space above the head when there is room, else high on the frame; never over the eyes.
  const room = headTop(plan, t);
  const cy = clamp(room - bh * 0.6, H * (H > W ? 0.155 : 0.12) + bh / 2, H * 0.24);
  const cx = W / 2 + (p.side ? 1 : -1) * Math.min(W * 0.12, (W - bw) / 2 - 30 * u);
  ctx.globalAlpha = clamp(a / 0.06) * (0.3 + 0.7 * out);
  ctx.translate(cx, cy + (1 - out) * -30 * u); ctx.rotate(tilt + 0.02 * Math.sin(a * 10) * (1 - clamp(a / life))); ctx.scale(sc, sc);
  // Sparks flying out from the corners.
  ctx.strokeStyle = S.accent; ctx.lineWidth = 9 * u; ctx.lineCap = 'round';
  const sp = easeOut(a / 0.35), fade = 1 - clamp((a - 0.3) / 0.3);
  if (fade > 0) {
    ctx.globalAlpha *= fade;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.3]]) {
      const x0 = dx * (bw / 2 + 14 * u), y0 = dy * (bh / 2 + 8 * u);
      ctx.beginPath(); ctx.moveTo(x0 + dx * 10 * u * sp, y0 + dy * 10 * u * sp); ctx.lineTo(x0 + dx * 42 * u * sp, y0 + dy * 34 * u * sp); ctx.stroke();
    }
    ctx.globalAlpha /= fade;
  }
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24 * u; ctx.shadowOffsetY = 10 * u;
  ctx.fillStyle = p.kind === 'number' ? S.accent : '#fff';
  roundRect(ctx, -bw / 2, -bh / 2, bw, bh, Math.min(bh / 2, 34 * u)); ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 7 * u; ctx.strokeStyle = '#111'; ctx.stroke();
  ctx.fillStyle = '#111'; ctx.fillText(p.text, 0, 5 * u, W * 0.7);
  ctx.restore();
}

function drawTitle(ctx: Ctx, plan: Plan, t: number, u: number) {
  const { w: W, h: H } = plan.out; const S = plan.settings; const T = plan.title!;
  const a = t - T.t0, out = clamp((T.t1 - t) / 0.25);
  ctx.save();
  const size = 70 * u;
  ctx.font = `900 ${size}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const words = (S.look === 'bold' ? T.text.toUpperCase() : T.text).split(/\s+/);
  const lines = wrapLines(ctx, words, W * 0.78).map(l => l.map(k => words[k]).join(' '));
  const lh = size * 1.18, bw = Math.max(...lines.map(l => ctx.measureText(l).width)) + 70 * u, bh = lines.length * lh + 46 * u;
  const cy = (H > W ? H * 0.2 : H * 0.14) + (1 - easeOut(a / 0.35)) * -60 * u + (1 - out) * -40 * u;
  ctx.globalAlpha = Math.min(clamp(a / 0.2), out);
  const sc = backOut(a / 0.3, 1.6);
  ctx.translate(W / 2, cy); ctx.scale(sc, sc); ctx.rotate(-0.025);
  ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 30 * u; ctx.shadowOffsetY = 10 * u;
  ctx.fillStyle = S.look === 'clean' ? 'rgba(12,12,16,0.85)' : '#fff';
  roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 20 * u); ctx.fill();
  ctx.shadowColor = 'transparent';
  // Accent strip wiping in under the text.
  const wipe = easeOut((a - 0.2) / 0.4);
  ctx.fillStyle = S.accent; roundRect(ctx, -bw / 2, bh / 2 - 14 * u, bw * wipe, 14 * u, 7 * u); ctx.fill();
  ctx.fillStyle = S.look === 'clean' ? '#fff' : '#111';
  lines.forEach((l, i) => ctx.fillText(l, 0, -bh / 2 + 23 * u + lh / 2 + i * lh - 4 * u));
  ctx.restore();
}

function drawNameTag(ctx: Ctx, plan: Plan, t: number, u: number) {
  const { w: W, h: H } = plan.out; const S = plan.settings; const N = plan.nameTag!;
  const a = t - N.t0, out = clamp((N.t1 - t) / 0.3);
  const x = 110 * u, y = H > W ? H * 0.19 : H * 0.16;
  ctx.save();
  ctx.font = `900 ${56 * u}px ${FONT}`; const nw = ctx.measureText(N.name).width;
  ctx.font = `800 ${34 * u}px ${FONT}`; const rw = N.role ? ctx.measureText(N.role).width : 0;
  const bw = Math.max(nw, rw) + 64 * u, slide = easeOut(a / 0.45) * out;
  ctx.beginPath(); ctx.rect(x, y - 80 * u, bw * slide + 20 * u, 200 * u); ctx.clip();
  ctx.fillStyle = S.accent; ctx.fillRect(x, y - 54 * u, 14 * u, N.role ? 130 * u : 84 * u);
  ctx.fillStyle = 'rgba(12,12,16,0.82)'; ctx.fillRect(x + 14 * u, y - 54 * u, bw, 84 * u);
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.font = `900 ${56 * u}px ${FONT}`; ctx.fillText(N.name, x + 44 * u, y - 10 * u);
  if (N.role) {
    ctx.fillStyle = S.accent; ctx.fillRect(x + 14 * u, y + 30 * u, rw + 64 * u, 46 * u);
    ctx.fillStyle = '#111'; ctx.font = `800 ${34 * u}px ${FONT}`; ctx.fillText(N.role, x + 44 * u, y + 54 * u);
  }
  ctx.restore();
}

function drawEndCard(ctx: Ctx, plan: Plan, t: number, u: number) {
  const { w: W, h: H } = plan.out; const S = plan.settings; const E = plan.endCard!;
  const a = t - E.t0;
  ctx.save();
  ctx.fillStyle = `rgba(8,8,12,${0.62 * easeOut(a / 0.5)})`; ctx.fillRect(0, 0, W, H);
  const cy = H > W ? H * 0.5 : H * 0.62;
  ctx.translate(W / 2, cy);
  ctx.font = `900 ${96 * u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const words = (S.look === 'bold' ? E.text.toUpperCase() : E.text).split(/\s+/);
  const lines = wrapLines(ctx, words, W * 0.8).map(l => l.map(k => words[k]).join(' '));
  const lh = 110 * u;
  // Words pop in one after another; the first word sits on the highlight colour.
  let wi = 0; const space = ctx.measureText(' ').width;
  ctx.textAlign = 'left';
  lines.forEach((l, i) => {
    const y = (i - (lines.length - 1) / 2) * lh;
    const ws = l.split(' '); let x = -ctx.measureText(l).width / 2;
    for (const w of ws) {
      const ww = ctx.measureText(w).width, d = 0.2 + wi * 0.09, k = backOut((a - d) / 0.3, 2.2);
      ctx.save(); ctx.translate(x + ww / 2, y); ctx.scale(k, k); ctx.translate(-(x + ww / 2), -y);
      if (wi === 0) { ctx.fillStyle = S.accent; roundRect(ctx, x - 16 * u, y - 58 * u, ww + 32 * u, 116 * u, 18 * u); ctx.fill(); }
      else { ctx.lineJoin = 'round'; ctx.lineWidth = 14 * u; ctx.strokeStyle = '#000'; ctx.strokeText(w, x, y); }
      ctx.fillStyle = wi === 0 ? '#111' : '#fff'; ctx.fillText(w, x, y);
      ctx.restore();
      x += ww + space; wi++;
    }
  });
  ctx.textAlign = 'center';
  // Accent line sweeping in above the text.
  const sw = easeOut((a - 0.3) / 0.5);
  ctx.fillStyle = S.accent; ctx.fillRect(-W * 0.3 * sw, -lines.length * lh / 2 - 30 * u, W * 0.6 * sw, 10 * u);
  // Follow button with a plus, pulsing (only when the text doesn't already say follow).
  if (/follow|sundan/i.test(E.text)) { ctx.restore(); return; }
  const by = (lines.length / 2) * lh + 80 * u, pulse = 1 + 0.05 * Math.sin(Math.max(0, a - 0.6) * 8) * clamp((a - 0.6) / 0.2);
  ctx.save(); ctx.translate(0, by); ctx.scale(pulse * easeOut((a - 0.4) / 0.3), pulse * easeOut((a - 0.4) / 0.3));
  ctx.fillStyle = S.accent; roundRect(ctx, -190 * u, -52 * u, 380 * u, 104 * u, 52 * u); ctx.fill();
  ctx.fillStyle = '#111'; ctx.font = `900 ${52 * u}px ${FONT}`; ctx.fillText('+  FOLLOW', 0, 4 * u);
  ctx.restore();
  ctx.restore();
}
