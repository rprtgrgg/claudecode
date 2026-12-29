/* Kislapp film looks. Each look is a colour recipe modelled on how real film behaves: a tone curve for each colour layer, colours that
   get denser instead of louder, skin that stays skin, light that spreads around bright spots, and grain that lives in the midtones.
   The recipe becomes a small colour table once, and the graphics chip then looks every pixel up in it. No dependencies. */
const LOOKS = [
  /* ev: exposure in stops | wb: warmth, tint | R G B: the curve of each layer at 0, 1/4, 1/2, 3/4, 1 | sat, dens: colour strength and density | hl, sd: how much colour the lights and the darks lose
     sh, hi: the colour of the darks and the lights (a, b in OKLab) | hue: [turn, strength, light] for red, skin, yellow, green, cyan, blue, magenta
     halo: strength and its colour | glow: wide soft light | grain, soft, vig, flash */
  {id: 'portrait', name: 'Portrait', ev: .12, wb: [.045, .012], R: [.024, .262, .535, .795, .985], G: [.022, .250, .522, .783, .976], B: [.030, .248, .506, .760, .955], sat: .95, dens: .04, hl: .22, sd: .15, sh: [.000, -.002], hi: [.002, .006],
    hue: [[4, .95, .005], [2, .94, .018], [-6, .82, .01], [-14, .70, .004], [6, .78, .004], [-8, .78, .012], [6, .88, .004]], halo: [.14, [1, .42, .16]], glow: .07, grain: .030, soft: .18, vig: .06, flash: 0},
  {id: 'golden', name: 'Golden', ev: .10, wb: [.12, -.004], R: [.042, .270, .552, .810, .985], G: [.032, .238, .514, .778, .964], B: [.038, .214, .446, .692, .892], sat: 1.02, dens: .10, hl: .12, sd: .05, sh: [.005, .005], hi: [.003, .014],
    hue: [[8, 1.02, 0], [0, .90, .012], [-6, 1.0, .012], [-20, .84, -.01], [-10, .70, 0], [-14, .64, 0], [10, .90, 0]], halo: [.26, [1, .46, .12]], glow: .11, grain: .046, soft: .28, vig: .14, flash: 0},
  {id: 'fresh', name: 'Fresh', ev: .26, wb: [-.085, -.02], R: [.026, .246, .508, .776, .968], G: [.040, .280, .556, .818, .990], B: [.046, .280, .552, .814, .992], sat: 1.0, dens: .05, hl: .16, sd: .10, sh: [-.017, -.003], hi: [-.004, -.002],
    hue: [[-4, .98, .004], [-5, .92, .018], [8, .88, .014], [14, .98, .012], [2, 1.0, .004], [-12, .90, .016], [0, .96, .004]], halo: [.10, [1, .6, .5]], glow: .07, grain: .034, soft: .12, vig: .03, flash: 0},
  {id: 'chrome', name: 'Chrome', ev: -.02, wb: [-.03, -.022], R: [.018, .184, .466, .768, .972], G: [.022, .192, .474, .770, .970], B: [.034, .210, .478, .756, .950], sat: .74, dens: .22, hl: .34, sd: .34, sh: [-.006, -.008], hi: [-.004, .007],
    hue: [[4, 1.02, -.025], [3, .94, .006], [-4, .82, 0], [-18, .58, -.035], [14, .74, -.035], [-16, .86, -.05], [4, .8, -.01]], halo: [.08, [1, .6, .4]], glow: .02, grain: .042, soft: .06, vig: .16, flash: 0},
  {id: 'cinema', name: 'Cinema', ev: .02, wb: [.03, -.004], R: [.016, .172, .488, .808, .975], G: [.026, .188, .474, .772, .952], B: [.044, .216, .466, .724, .888], sat: .90, dens: .24, hl: .24, sd: .02, sh: [-.026, -.020], hi: [.003, .010],
    hue: [[8, 1.0, -.01], [3, 1.06, .008], [-16, .90, 0], [26, .66, -.025], [8, 1.0, -.02], [-28, .84, -.02], [-6, .80, 0]], halo: [.34, [1, .40, .18]], glow: .20, grain: .038, soft: .20, vig: .28, flash: 0},
  {id: 'night', name: 'Night', ev: .18, wb: [-.215, .006], R: [.024, .196, .484, .788, .975], G: [.036, .234, .512, .782, .975], B: [.078, .290, .556, .800, .985], sat: .98, dens: .12, hl: .16, sd: .02, sh: [-.018, -.022], hi: [.000, .004],
    hue: [[8, 1.12, .004], [4, 1.14, .014], [-4, 1.0, 0], [20, .84, -.01], [6, 1.02, -.01], [-20, .94, 0], [4, 1.0, 0]], halo: [1.15, [1, .16, .05]], glow: .16, grain: .056, soft: .22, vig: .18, flash: 0},
  {id: 'party', name: 'Disposable', ev: .12, wb: [.02, .018], R: [.046, .230, .550, .842, .994], G: [.044, .222, .524, .812, .982], B: [.060, .222, .494, .772, .945], sat: 1.10, dens: .12, hl: .14, sd: 0, sh: [-.008, .004], hi: [.001, .008],
    hue: [[4, 1.06, 0], [0, .92, .010], [-4, 1.02, 0], [-10, .98, -.01], [2, 1.04, 0], [-10, 1.04, -.01], [4, 1.04, 0]], halo: [.36, [1, .36, .16]], glow: .10, grain: .072, soft: .55, vig: .42, flash: .5},
  {id: 'bw', name: 'B&W', ev: .22, bw: [.42, .42, .16], R: [.018, .188, .510, .826, .985], sh: [0, 0], hi: [.0006, .002], halo: [.16, [1, 1, 1]], glow: .10, grain: .070, soft: .14, vig: .24, flash: 0}
];
/* ---------- from recipe to colour table ---------- */
const N3 = 32, HUES = [25, 55, 100, 145, 200, 262, 335];
function table(k) {
  if (k.lut) return k.lut;
  const cv = P => { const X = [0, .25, .5, .75, 1], d = X.slice(1).map((x, i) => (P[i + 1] - P[i]) / .25), m = [d[0], ...[1, 2, 3].map(i => d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])), d[3]]; return x => { x = Math.min(1, Math.max(0, x)); const i = Math.min(3, x * 4 | 0), t = x * 4 - i, a = t * t, b = a * t; return (2 * b - 3 * a + 1) * P[i] + (b - 2 * a + t) * .25 * m[i] + (3 * a - 2 * b) * P[i + 1] + (b - a) * .25 * m[i + 1]; }; };
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, enc = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055, sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const lab = (r, g, b) => { const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b); return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
  const rgb = (L, a, b) => { const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3; return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.7076147010 * s]; };
  const cR = cv(k.R), cG = k.bw ? cR : cv(k.G), cB = k.bw ? cR : cv(k.B), gain = 2 ** k.ev, W = k.wb ? [1 + k.wb[0] * .55 + k.wb[1] * .4, 1 - k.wb[1] * .8, 1 - k.wb[0] * .9 + k.wb[1] * .4] : [1, 1, 1];
  const hueAt = h => { let i = HUES.findIndex(x => h < x); if (i < 0) i = 0; const j = (i + 6) % 7; let a = HUES[j], b = HUES[i]; if (b <= a) { b += 360; if (h < a) h += 360; } let t = (h - a) / (b - a); t = t * t * (3 - 2 * t); return k.hue[j].map((v, q) => v + (k.hue[i][q] - v) * t); };
  /* white stays white: the colour balance never makes the picture darker or brighter */
  const wl = .2126 * W[0] + .7152 * W[1] + .0722 * W[2], out = new Uint8Array(N3 ** 3 * 4), V = Array.from({length: N3}, (_, i) => lin(i / (N3 - 1)));
  /* more light, with a shoulder instead of a hard edge */
  const push = v => { v *= gain; return v > .8 ? .8 + .2 * (1 - Math.exp(-(v - .8) / .2)) / (1 - Math.exp(-(gain - .8) / .2)) : v; };
  for (let b = 0; b < N3; b++) for (let g = 0; g < N3; g++) for (let r = 0; r < N3; r++) {
    let x = V[r], y = V[g], z = V[b];
    if (k.bw) { x = y = z = x * k.bw[0] + y * k.bw[1] + z * k.bw[2]; }
    x = cR(enc(push(x * W[0] / wl))); y = cG(enc(push(y * W[1] / wl))); z = cB(enc(push(z * W[2] / wl)));
    let [L, A, B] = lab(lin(x), lin(y), lin(z)), C = Math.hypot(A, B);
    if (!k.bw && C > 1e-4) { let h = Math.atan2(B, A) * 180 / Math.PI; if (h < 0) h += 360; const [dh, sat, dl] = hueAt(h), w = sm(.015, .07, C); h = (h + dh * w) * Math.PI / 180;
      const C2 = C * k.sat * (1 + (sat - 1) * w) * (1 - k.hl * sm(.74, 1, L)) * (1 - k.sd * (1 - sm(.08, .38, L))); L += dl * w - k.dens * C * C * 2.2 * sm(.2, .6, L); C = C2 > .16 ? .16 + (C2 - .16) * .72 : C2; A = C * Math.cos(h); B = C * Math.sin(h); }
    const d = (1 - L) ** 2 * sm(.02, .22, L), e = L * L * (1 - .55 * sm(.9, 1, L)); A += k.sh[0] * d * 1.6 + k.hi[0] * e; B += k.sh[1] * d * 1.6 + k.hi[1] * e;
    /* a colour the screen cannot show loses strength, never its hue */
    let q = rgb(L, A, B); if (Math.min(...q) < -.001 || Math.max(...q) > 1.001) { let lo = 0, hi = 1; for (let n = 0; n < 7; n++) { const t = (lo + hi) / 2; q = rgb(L, A * t, B * t); if (Math.min(...q) < -.001 || Math.max(...q) > 1.001) hi = t; else lo = t; } q = rgb(L, A * lo, B * lo); }
    const o = (g * N3 * N3 + b * N3 + r) * 4; for (let n = 0; n < 3; n++) out[o + n] = Math.round(255 * enc(Math.min(1, Math.max(0, q[n])))); out[o + 3] = 255;
  }
  return k.lut = out;
}
const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0,1);}', PRE = `precision highp float;varying vec2 v;uniform sampler2D t;`, SRC = `uniform vec2 sc,off;uniform float mir;vec3 g(vec2 p){p=clamp(p,0.,1.);if(mir>.5)p.x=1.-p.x;return texture2D(t,(p-.5)*sc+.5+off).rgb;}`;
/* where the light is: bright spots only, small */
const BRIGHT = PRE + SRC + `uniform vec2 px;void main(){vec3 s=vec3(0);for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec3 c=g(v+(vec2(float(i),float(j))-1.5)*px*.25);float m=max(c.r,max(c.g,c.b)),k=smoothstep(.72,1.,m);s+=c*c*k*k;}gl_FragColor=vec4(sqrt(s/16.),1.);}`;
const BLUR = PRE + `uniform vec2 px;void main(){vec3 s=vec3(0);float n=0.;for(int i=-6;i<=6;i++){float f=float(i),k=exp(-f*f/12.);vec3 c=texture2D(t,v+px*f).rgb;s+=c*c*k;n+=k;}gl_FragColor=vec4(sqrt(s/n),1.);}`;
const FRAG = PRE + SRC + `uniform sampler2D lut,hal,wid;uniform float T,asp,mixv;uniform vec4 F,H;uniform vec2 G,res;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y)-.5;}
vec3 look(vec3 c){c=clamp(c,0.,1.);float b=c.b*31.,i=floor(b);vec2 u=vec2((c.r*31.+.5)/1024.,(c.g*31.+.5)/32.);return mix(texture2D(lut,u+vec2(i/32.,0)).rgb,texture2D(lut,u+vec2(min(i+1.,31.)/32.,0)).rgb,b-i);}
void main(){vec2 e=v-.5;float r=length(e*vec2(asp,1.))/length(vec2(asp,1.)*.5);vec3 o=g(v),c=o;
 if(F.y>0.){vec2 d=vec2(.0011/asp,.0011);c=mix(c,(g(v+d)+g(v-d)+g(v+vec2(d.x,-d.y))+g(v+vec2(-d.x,d.y))+2.*o)/6.,F.y);}
 vec3 l=pow(c,vec3(2.2)),a=texture2D(hal,v).rgb,w=texture2D(wid,v).rgb;a*=a;w*=w;
 if(F.w>0.){float f=smoothstep(1.02,.12,length((v-vec2(.5,.54))*vec2(asp,1.)*1.5));l*=1.+F.w*(f*.62-.24);}
 l+=a*H.rgb*H.a*.55+w*(.35+.65*H.rgb)*G.y*1.1;l*=1.-F.z*smoothstep(.38,1.18,r);
 l=mix(l,1.-exp(-(l-.82)*5.5555)*.18,step(.82,l));c=look(pow(max(l,0.),vec3(1./2.2)));
 if(G.x>0.){float y=dot(c,vec3(.3,.59,.11)),k=G.x*(.38+1.5*y*(1.-y)*(1.35-.7*y))*(1.-.75*smoothstep(.72,1.,y));float tk=floor(T*12.);vec2 q=v*res+vec2(h(vec2(tk,3.)),h(vec2(tk,7.)))*97.,z=mat2(.8,.6,-.6,.8)*q;
  float m=n(q*.62)*.9+n(z*.34+11.)*.8+n(q*.17+z*.05+29.)*.35;c+=k*1.5*(m+.28*vec3(n(z*.55+3.),n(q*.55+47.),n(z*.55+83.)));}
 gl_FragColor=vec4(mix(o,clamp(c,0.,1.),mixv),1.);}`;
/* a simpler version with the same colours, for a phone that cannot run the full one */
const LITE = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;uniform sampler2D t;` + SRC + `uniform sampler2D lut;uniform float mixv;
vec3 look(vec3 c){float b=c.b*31.,i=floor(b);vec2 u=vec2((c.r*31.+.5)/1024.,(c.g*31.+.5)/32.);return mix(texture2D(lut,u+vec2(i/32.,0)).rgb,texture2D(lut,u+vec2(min(i+1.,31.)/32.,0)).rgb,b-i);}
void main(){vec3 o=g(v);gl_FragColor=vec4(mix(o,look(o),mixv),1.);}`;
class Film {
  constructor(canvas) {
    const g = this.g = canvas.getContext('webgl', {preserveDrawingBuffer: true, antialias: false, alpha: false}); if (!g) throw new Error('no-webgl'); this.c = canvas; this.luts = new Map; this.small = null;
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0);
    const sh = (k, s) => { const o = g.createShader(k); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); return o; };
    const make = (frag, names) => { const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VERT)); g.attachShader(p, sh(g.FRAGMENT_SHADER, frag)); g.bindAttribLocation(p, 0, 'a'); g.linkProgram(p); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); const u = {p}; for (const n of names.split(' ')) u[n] = g.getUniformLocation(p, n); return u; };
    try { this.bright = make(BRIGHT, 't sc off mir px'); this.blur = make(BLUR, 't px'); this.main = make(FRAG, 't sc off mir lut hal wid T asp mixv F H G res'); if (!g.getProgramParameter(this.main.p, g.LINK_STATUS) || g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS) < 4) throw 0; this.room(.75); g.bindFramebuffer(g.FRAMEBUFFER, this.small.f[0].b); if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) throw 0; } catch (e) { this.lite = true; this.main = make(LITE, 't sc off mir lut mixv'); } g.bindFramebuffer(g.FRAMEBUFFER, null);
    this.tex = this.set(g.createTexture());
  }
  set(t, f = this.g.LINEAR) { const g = this.g; g.bindTexture(g.TEXTURE_2D, t); for (const [k, x] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, f], [g.TEXTURE_MAG_FILTER, f]]) g.texParameteri(g.TEXTURE_2D, k, x); return t; }
  /* small pictures for the light around bright spots: two at a quarter size, two much smaller */
  room(asp) {
    const g = this.g; if (this.small && Math.abs(this.small.asp - asp) < .01) return this.small; const old = this.small; if (old) for (const f of old.f) { g.deleteTexture(f.t); g.deleteFramebuffer(f.b); }
    const f = [256, 256, 64, 64].map(h => { const w = Math.max(8, Math.round(h * asp)), t = this.set(g.createTexture()), b = g.createFramebuffer(); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null); g.bindFramebuffer(g.FRAMEBUFFER, b); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return {t, b, w, h}; }); return this.small = {asp, f};
  }
  lut(k) { const g = this.g; let t = this.luts.get(k); if (!t) { t = this.set(g.createTexture()); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, N3 * N3, N3, 0, g.RGBA, g.UNSIGNED_BYTE, table(k)); this.luts.set(k, t); } return t; }
  /* src: image, canvas or video. Covers the canvas, centred. */
  draw(src, look, {time = 0, mirror = false, mix = 1, zoom = 1, x = 0, y = 0, upload = true} = {}) {
    const g = this.g, w = this.c.width, h = this.c.height, sw = src.videoWidth || src.naturalWidth || src.width, sh = src.videoHeight || src.naturalHeight || src.height; if (!sw || !sh) return false;
    g.activeTexture(g.TEXTURE0); const L = this.lut(look), R = this.lite ? null : this.room(w / h).f; g.bindTexture(g.TEXTURE_2D, this.tex);
    if (upload || this.src !== src) { g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, src); } this.src = src;
    const a = sw / sh, b = w / h, cover = u => { g.uniform2f(u.sc, (a > b ? b / a : 1) / zoom, (a > b ? 1 : a / b) / zoom); g.uniform2f(u.off, x, y); g.uniform1f(u.mir, mirror ? 1 : 0); }, pass = (u, from, to, px, py) => { g.useProgram(u.p); g.bindFramebuffer(g.FRAMEBUFFER, to.b); g.viewport(0, 0, to.w, to.h); g.bindTexture(g.TEXTURE_2D, from); g.uniform1i(u.t, 0); if (u.sc) cover(u); g.uniform2f(u.px, px, py); g.drawArrays(g.TRIANGLES, 0, 3); };
    if (R) { pass(this.bright, this.tex, R[0], 1 / R[0].w, 1 / R[0].h); pass(this.blur, R[0].t, R[1], 1.1 / R[0].w, 0); pass(this.blur, R[1].t, R[0], 0, 1.1 / R[0].h); pass(this.blur, R[0].t, R[2], 1.5 / R[2].w, 0); pass(this.blur, R[2].t, R[3], 0, 1.5 / R[2].h); }
    const u = this.main; g.bindFramebuffer(g.FRAMEBUFFER, null); g.useProgram(u.p); g.viewport(0, 0, w, h); [[this.tex, u.t], [L, u.lut], ...(R ? [[R[0].t, u.hal], [R[3].t, u.wid]] : [])].forEach(([t, l], i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); g.uniform1i(l, i); }); g.activeTexture(g.TEXTURE0); cover(u);
    g.uniform1f(u.mixv, mix); if (R) { g.uniform1f(u.T, time); g.uniform1f(u.asp, b); g.uniform4f(u.F, 0, look.soft, look.vig, look.flash); g.uniform4f(u.H, ...look.halo[1], look.halo[0]); g.uniform2f(u.G, look.grain, look.glow); const s = Math.min(1, 1100 / h); g.uniform2f(u.res, w * s, h * s); }
    g.drawArrays(g.TRIANGLES, 0, 3); return true;
  }
}
/* The caption, frame and supplier mark that each look prints on the photo. */
const MON = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function fit(x, s, font, size, max) { let z = size; do { x.font = font.replace('$', z + 'px'); if (x.measureText(s).width <= max) break; z *= .94; } while (z > 8); return z; }
function stamp(x, w, h, look, ev) {
  const u = w/100, d = ev.date, id = look.id, dd = String(d.getDate()).padStart(2,'0'), mm = String(d.getMonth()+1).padStart(2,'0'), yy = String(d.getFullYear());
  const F = 'Figtree, system-ui, sans-serif', long = d.toLocaleDateString('en-US', {month:'long', day:'numeric', year:'numeric'});
  x.save(); x.textBaseline = 'alphabetic'; x.lineJoin = 'round';
  let bx = w-4.5*u, by = 4.5*u, bcol = '#fff', base = h-5*u, onPaper = false;
  if (id === 'cinema') {
    const b = h*.088; x.fillStyle = '#050507'; x.fillRect(0,0,w,b); x.fillRect(0,h-b,w,b);
    x.fillStyle = '#efe7d6'; x.textAlign = 'center'; fit(x, ev.name, 'italic 500 $ "Cormorant Garamond", Georgia, serif', 6.6*u, 84*u); x.fillText(ev.name, w/2, h-b*.52);
    x.font = `500 ${2.5*u}px ${F}`; x.fillStyle = '#b9b2a4'; x.fillText(long, w/2, h-b*.2); by = b*.24;
  } else if (id === 'golden') {
    onPaper = true; const m = 4.6*u, bt = 18*u; x.fillStyle = '#f7f5ef';
    x.beginPath(); x.rect(0,0,w,h); x.rect(m,m,w-2*m,h-m-bt); x.fill('evenodd');
    x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = .35*u; x.strokeRect(m,m,w-2*m,h-m-bt);
    x.fillStyle = '#23263a'; x.textAlign = 'left'; fit(x, ev.name, '700 $ Caveat, "Segoe Print", cursive', 9.4*u, (ev.logo||ev.brand)?56*u:86*u); x.fillText(ev.name, m+1.5*u, h-bt*.46);
    x.font = `500 ${5.4*u}px Caveat, "Segoe Print", cursive`; x.globalAlpha = .75; x.fillText(long, m+1.5*u, h-bt*.12); x.globalAlpha = 1; bcol = '#23263a'; bx = w-m-1*u; by = h-bt*.72;
  } else if (id === 'bw') {
    const b = 6.2*u; x.fillStyle = '#0a0a0b'; x.fillRect(0,0,w,b); x.fillRect(0,h-b*1.5,w,b*1.5); x.fillRect(0,0,2.4*u,h); x.fillRect(w-2.4*u,0,2.4*u,h);
    x.fillStyle = '#f1efe9'; x.textAlign = 'left'; fit(x, ev.name, '600 $ '+F, 3.9*u, 62*u); x.fillText(ev.name, 4*u, h-b*.52); x.textAlign = 'right'; x.font = `500 ${3.2*u}px ${F}`; x.fillStyle = '#aaa79f'; x.fillText(`${dd}.${mm}.${yy}`, w-4*u, h-b*.54); by = 1.5*u; bx = w-4*u;
  } else {
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 1.6*u; x.fillStyle = '#fff'; x.textAlign = 'left'; const z = fit(x, ev.name, '700 $ '+F, 4.9*u, 60*u); x.fillText(ev.name, 5*u, base);
    x.textAlign = 'right';
    if (id === 'party') { x.font = `${8.2*u}px VT323, monospace`; x.fillStyle = '#ff9a3c'; x.shadowColor = '#ff4a00'; x.shadowBlur = 2.2*u; x.fillText(`'${yy.slice(2)} ${mm} ${dd}`, w-5*u, base); }
    else { x.font = `500 ${3.8*u}px ${F}`; x.fillText(`${d.getDate()} ${MON[d.getMonth()]} ${yy}`, w-5*u, base); }
  }
  /* supplier mark */
  if (!onPaper) { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 1.4*u; x.shadowOffsetX = 0; } else { x.shadowColor = 'transparent'; }
  if (ev.logo) { const k = Math.min((onPaper?24:26)*u/ev.logo.width, (onPaper?11:id==='cinema'?h*.05:id==='bw'?4*u:9*u)/(ev.logo.height)*(onPaper?u:id==='cinema'||id==='bw'||id==='x'?1:1)); const lw = ev.logo.width*k, lh = ev.logo.height*k; x.drawImage(ev.logo, id==='cinema' ? (w-lw)/2 : bx-lw, by, lw, lh); }
  else if (ev.brand) { x.textAlign = id==='cinema' ? 'center' : 'right'; x.fillStyle = bcol; fit(x, ev.brand, '700 $ '+F, id==='bw' ? 3*u : 3.5*u, onPaper ? 30*u : 48*u); x.fillText(ev.brand, id==='cinema' ? w/2 : bx, by + (onPaper ? 6*u : 3.2*u)); }
  x.restore();
}
/* One finished photo as a canvas. */
function develop(film, src, look, ev, w=1200, h=1600, opt={}) {
  const c = film.c, W = c.width, H = c.height; c.width = w; c.height = h; const ok = film.draw(src, look, opt);
  const o = document.createElement('canvas'); o.width = w; o.height = h; const x = o.getContext('2d'); if (ok) { x.drawImage(c, 0, 0); stamp(x, w, h, look, ev); }
  c.width = W; c.height = H; return ok ? o : null;
}
/* Printable table card, 1240 x 1860. Without a link the QR area says so instead of showing a fake code. */
function tableCard(c, ev, url, shots, open) {
  c.width = 1240; c.height = 1860; const x = c.getContext('2d'), F = 'Figtree, system-ui, sans-serif', INK = '#0c0d22', PINK = '#ff5a9c';
  x.fillStyle = '#fff'; x.fillRect(0, 0, 1240, 1860); x.textAlign = 'center'; x.lineCap = x.lineJoin = 'round'; if ('letterSpacing' in x) x.letterSpacing = '-4px';
  /* the event's name, on one or two lines */
  const nm = ev.name.trim() || 'Your event'; let L = [nm], z = 112; x.font = `600 ${z}px ${F}`;
  if (x.measureText(nm).width > 1060 && nm.includes(' ')) { const w = nm.split(' '); let best = 1e9; for (let i = 1; i < w.length; i++) { const a = [w.slice(0, i).join(' '), w.slice(i).join(' ')], m = Math.max(...a.map(s => x.measureText(s).width)); if (m < best) { best = m; L = a; } } }
  while (z > 44 && Math.max(...L.map(s => { x.font = `600 ${z}px ${F}`; return x.measureText(s).width; })) > 1060) z -= 2;
  x.fillStyle = INK; const lh = z * 1.04, y0 = 212 - (L.length - 1) * lh / 2 + z * .35; L.forEach((s, i) => x.fillText(s, 620, y0 + i * lh));
  /* the sparkler and the code */
  const cx = 620, cy = 868, q = 520, h = q / 2 + 40; x.strokeStyle = PINK; x.lineWidth = 21;
  for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, s = Math.sin(a), k = Math.cos(a), m = h / Math.max(Math.abs(s), Math.abs(k)) * (i % 6 === 3 ? .93 : 1) + 34, e = m + (i % 2 ? 54 : 96); x.beginPath(); x.moveTo(cx + m * s, cy - m * k); x.lineTo(cx + e * s, cy - e * k); x.stroke(); }
  if (url && window.qrcode) { const r = qrcode(0, 'M'); r.addData(url); r.make(); const n = r.getModuleCount(), k = q / n; x.fillStyle = INK; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (r.isDark(i, j)) x.fillRect(cx - q / 2 + j * k, cy - q / 2 + i * k, k + .6, k + .6); }
  else { x.fillStyle = '#8a8fb8'; x.font = `600 46px ${F}`; x.fillText('QR code goes here', cx, cy + 14); }
  if ('letterSpacing' in x) x.letterSpacing = '-3px'; x.fillStyle = INK; x.font = `600 88px ${F}`; x.fillText(open === 'now' ? 'Scan. Shoot. Share.' : open === 'host' ? 'Scan. Shoot. See it together.' : 'Scan. Shoot. See it tomorrow.', 620, 1444);
  if ('letterSpacing' in x) x.letterSpacing = '-1px'; x.fillStyle = '#5a5c74'; x.font = `500 50px ${F}`; x.fillText(`${shots} shots each. No app to download.`, 620, 1528);
  /* whose party camera it is, and Kislapp's own small mark */
  const own = ev.logo || ev.brand, K = .2, kx = own ? 1240 - 90 - 833 * K : 620 - 407 * K, ky = 1768;
  if (ev.logo) { const k = Math.min(380 / ev.logo.width, 104 / ev.logo.height); x.drawImage(ev.logo, 90, 1748 - ev.logo.height * k / 2, ev.logo.width * k, ev.logo.height * k); } else if (ev.brand) { x.textAlign = 'left'; x.fillStyle = INK; let b = 44; x.font = `600 ${b}px ${F}`; while (b > 24 && x.measureText(ev.brand).width > 780) x.font = `600 ${--b}px ${F}`; x.fillText(ev.brand, 90, 1768); }
  if (own) { x.fillStyle = '#e4e5ee'; x.fillRect(90, 1652, 1060, 2); }
  x.save(); x.translate(kx, ky); x.scale(K, K); x.strokeStyle = INK; x.lineWidth = 38; x.stroke(new Path2D('M0-172V0M68-102L0-44M27-67L72 0M130-96V0M254-84C248-97 235-104 217-104H213C193-104 180-94 180-78S193-54 217-51S257-42 257-25S241 2 219 2H214C195 2 180-6 174-20M313-172V-36C313-12 322 0 344 0M488-51A53 53 0 1 1 382-51A53 53 0 1 1 488-51M488-104V0M546-51A53 53 0 1 1 652-51A53 53 0 1 1 546-51M546-104V68M708-51A53 53 0 1 1 814-51A53 53 0 1 1 708-51M708-104V68'));
  x.strokeStyle = PINK; x.lineWidth = 12; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r = i % 2 ? 42 : 54; x.beginPath(); x.moveTo(130 + 27 * Math.sin(a), -186 - 27 * Math.cos(a)); x.lineTo(130 + r * Math.sin(a), -186 - r * Math.cos(a)); x.stroke(); } x.fillStyle = PINK; x.beginPath(); x.arc(130, -186, 10.5, 0, 7); x.fill(); x.restore();
}
