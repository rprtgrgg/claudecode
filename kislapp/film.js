/* Kislapp film looks: one shader, eight looks, plus the caption each look prints on the photo.
   Used by the camera page. No dependencies. */
const LOOKS = [
  /* A: exposure, contrast, saturation, fade | B: warmth, vignette, grain, softness
     C: colour split, scan lines, light leak, glow | D: flash, sepia, dust, tape jitter */
  {id:'cine',  name:'Cinematic', A:[1.04,.62,.92,.02], B:[.10,.42,.05,0],  C:[0,0,0,.34],    D:[0,0,0,0],    SH:[-.05,.025,.075], HI:[.075,.02,-.06], HA:[1,.55,.25]},
  {id:'film',  name:'90s film',  A:[1.08,.34,1.16,.05],B:[.34,.30,.10,0],  C:[.0012,0,.62,.26], D:[0,0,.12,0],SH:[.02,.035,-.01],  HI:[.06,.025,-.05], HA:[1,.35,.12]},
  {id:'flash', name:'Party flash',A:[1.12,.55,1.12,0], B:[-.06,.62,.07,0], C:[0,0,0,.10],    D:[.62,0,0,0],  SH:[-.01,.03,.02],   HI:[.02,.02,0],     HA:[1,.8,.7]},
  {id:'old',   name:'Old photo', A:[1.06,.18,.42,.15], B:[.20,.50,.12,.35], C:[0,0,0,.10],   D:[0,.78,.75,0], SH:[.05,.02,-.02],  HI:[.02,.0,-.05],   HA:[1,.8,.6]},
  {id:'bw',    name:'B&W',A:[1.10,.72,0,.015],B:[0,.42,.15,0],   C:[0,0,0,.18],    D:[0,0,.10,0],  SH:[0,0,0],          HI:[0,0,0],         HA:[1,1,1]},
  {id:'vhs',   name:'VHS tape',  A:[1.06,.24,1.34,.06],B:[-.05,.26,.09,1], C:[.0062,.20,0,.22], D:[0,0,0,1],  SH:[.03,-.01,.06],   HI:[.02,-.01,.03],  HA:[1,.4,.8]},
  {id:'dream', name:'Dreamy',    A:[1.10,.10,1.02,.09],B:[.08,.12,.03,.25], C:[.0010,0,.22,.85], D:[0,0,0,0], SH:[.045,.0,.055],   HI:[.05,.0,.03],    HA:[1,.72,.86]},
  {id:'clean', name:'Clean',     A:[1,0,1,0],          B:[0,0,0,0],        C:[0,0,0,0],      D:[0,0,0,0],    SH:[0,0,0],          HI:[0,0,0],         HA:[1,1,1]}
];
const FRAG = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 sc,off;uniform float mir,T,asp,mixv;uniform vec4 A,B,C,D;uniform vec3 SH,HI,HA;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec3 g(vec2 p){p=clamp(p,0.,1.);if(mir>.5)p.x=1.-p.x;return texture2D(t,(p-.5)*sc+.5+off).rgb;}
float L(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){vec2 p=v;float tk=floor(T*12.);
 if(D.w>0.){float ln=floor(p.y*220.);p.x+=(h(vec2(ln,tk))-.5)*.0035*D.w;float b=smoothstep(.055,0.,abs(p.y-fract(T*.11)*1.3+.1));p.x+=b*(h(vec2(ln,tk+9.))-.4)*.05*D.w;if(p.y<.028)p.x+=(n(vec2(ln*.7,tk))-.2)*.09*D.w;}
 vec2 e=(p-.5);float r=length(e*vec2(asp,1.))/length(vec2(asp,1.)*.5);
 vec3 o=g(p),c=o;float s=B.w;
 if(s>0.){float k=.0028*s;c=(c*2.+g(p+vec2(k,0))+g(p-vec2(k,0))+g(p+vec2(k*2.,0))+g(p-vec2(k*2.,0))+g(p+vec2(0,k*.6))+g(p-vec2(0,k*.6)))/8.;}
 if(C.x>0.){vec2 d=e*C.x*(D.w>0.?0.:2.)+vec2(C.x*D.w,0);c.r=mix(c.r,g(p+d).r,.9);c.b=mix(c.b,g(p-d).b,.9);}
 if(C.w>0.){vec3 a=vec3(0);float w=h(p*vec2(911.,733.))*6.2832;for(int i=0;i<14;i++){float f=float(i)+.5;float an=f*2.39996+w,rd=sqrt(f/14.)*(.022+.030*C.w);vec3 q=g(p+vec2(cos(an)/asp,sin(an))*rd);a+=q*smoothstep(.45,1.,L(q));}c=1.-(1.-c)*(1.-clamp(a/14.*HA*C.w*1.7,0.,1.));}
 c*=A.x;if(D.x>0.){float f=smoothstep(.95,.05,length((p-vec2(.5,.52))*vec2(asp,1.)*1.55));c*=.62+f*1.05*D.x;c+=f*.035;}
 c*=vec3(1.+B.x*.16,1.+B.x*.02,1.-B.x*.20);
 float l=L(c);c=mix(vec3(l),c,A.z);
 c=clamp(c,0.,1.4);vec3 m=c/(1.+max(c-.85,0.)*.9);c=mix(m,m*m*(3.-2.*min(m,1.)),A.y);
 l=clamp(L(c),0.,1.);c+=SH*(1.-l)*(1.-l)*1.1+HI*l*l;
 if(D.y>0.){float b=n(p*3.+4.)*.6+n(p*9.)*.4;vec3 se=vec3(l*1.05+.05,l*.86+.035,l*.62+.02);c=mix(c,se,D.y);c+=(b-.5)*.10*D.y;}
 c=mix(c,vec3(.93,.90,.86),A.w*(1.-.6*l))+A.w*.10;
 if(C.z>0.){float a=n(vec2(p.y*2.2+T*.13,T*.09));float x=smoothstep(.62+.18*a,1.05,p.x)+.55*smoothstep(.22*a,-.10,p.x);c=1.-(1.-c)*(1.-clamp(vec3(1.,.36,.08)*x*C.z*(.55+.45*a),0.,1.));}
 c*=1.-B.y*smoothstep(.45,1.12,r)*.95;
 float ls=max(1.-2.*abs(l-.45),.25);vec2 gp=p*vec2(700.*asp,700.);float gr=(h(gp+tk*7.13)+n(gp*.55+tk*3.7)-1.);c+=gr*B.z*(.55+.6*ls);
 if(D.z>0.){float sx=floor(T*7.);float q=h(vec2(sx,3.));float li=smoothstep(.0016,.0,abs(p.x-q-.004*sin(p.y*9.)))*step(.45,h(vec2(sx,8.)));c+=li*.34*D.z;vec2 u=p*vec2(26.*asp,26.);vec2 id=floor(u);float dd=h(id+floor(T*3.)*1.7);float sp=smoothstep(.10*dd+.03,.0,length(fract(u)-vec2(h(id+2.),h(id+5.))));c+=sp*step(.975,dd)*.6*D.z;}
 if(C.y>0.){c*=1.-C.y*(.5+.5*sin(p.y*3.14159*2.*240.));if(p.y<.028)c+=h(vec2(floor(p.x*90.),floor(p.y*300.)+tk))*.25;}
 gl_FragColor=vec4(mix(o,clamp(c,0.,1.),mixv),1.);}`;
class Film {
  constructor(canvas) {
    const g = this.g = canvas.getContext('webgl', {preserveDrawingBuffer:true, antialias:false, alpha:false});
    if (!g) throw new Error('no-webgl');
    this.c = canvas;
    const sh = (k, s) => { const o = g.createShader(k); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); return o; };
    const p = this.p = g.createProgram();
    g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0,1);}'));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(p); g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0); g.bindAttribLocation(p, 0, 'a'); g.vertexAttribPointer(g.getAttribLocation(p,'a'), 2, g.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ['t','sc','off','mir','T','asp','mixv','A','B','C','D','SH','HI','HA']) this.u[n] = g.getUniformLocation(p, n);
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    for (const [k,x] of [[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE],[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, x);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
  }
  /* src: image, canvas or video. Covers the canvas, centred. */
  draw(src, look, {time=0, mirror=false, mix=1, zoom=1, x=0, y=0, upload=true}={}) {
    const g = this.g, u = this.u, w = this.c.width, h = this.c.height;
    const sw = src.videoWidth || src.naturalWidth || src.width, sh = src.videoHeight || src.naturalHeight || src.height;
    if (!sw || !sh) return false;
    if (upload || this.src !== src) g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, src);
    this.src = src; g.viewport(0, 0, w, h);
    const a = sw/sh, b = w/h;
    g.uniform2f(u.sc, (a>b ? b/a : 1)/zoom, (a>b ? 1 : a/b)/zoom); g.uniform2f(u.off, x, y);
    g.uniform1f(u.mir, mirror?1:0); g.uniform1f(u.T, time); g.uniform1f(u.asp, b); g.uniform1f(u.mixv, mix);
    for (const k of 'ABCD') g.uniform4fv(u[k], look[k]);
    for (const k of ['SH','HI','HA']) g.uniform3fv(u[k], look[k]);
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
  if (id === 'cine') {
    const b = h*.088; x.fillStyle = '#050507'; x.fillRect(0,0,w,b); x.fillRect(0,h-b,w,b);
    x.fillStyle = '#efe7d6'; x.textAlign = 'center'; fit(x, ev.name, 'italic 500 $ "Cormorant Garamond", Georgia, serif', 6.6*u, 84*u); x.fillText(ev.name, w/2, h-b*.52);
    x.font = `500 ${2.5*u}px ${F}`; x.fillStyle = '#b9b2a4'; x.fillText(long, w/2, h-b*.2); by = b*.24;
  } else if (id === 'flash' || id === 'old') {
    onPaper = true; const s = id==='old', m = (s?5:4.6)*u, bt = (s?15:18)*u; x.fillStyle = s ? '#e9dcc0' : '#f7f5ef';
    x.beginPath(); x.rect(0,0,w,h); x.rect(m,m,w-2*m,h-m-bt); x.fill('evenodd');
    x.strokeStyle = s ? 'rgba(80,50,20,.35)' : 'rgba(0,0,0,.18)'; x.lineWidth = .35*u; x.strokeRect(m,m,w-2*m,h-m-bt);
    x.fillStyle = s ? '#4b3420' : '#23263a'; x.textAlign = 'left'; const z = fit(x, ev.name, '700 $ Caveat, "Segoe Print", cursive', 9.4*u, (ev.logo||ev.brand)?56*u:86*u); x.fillText(ev.name, m+1.5*u, h-bt*.46);
    x.font = `500 ${5.4*u}px Caveat, "Segoe Print", cursive`; x.globalAlpha = .75; x.fillText(long, m+1.5*u, h-bt*.12); x.globalAlpha = 1; bcol = s ? '#4b3420' : '#23263a'; bx = w-m-1*u; by = h-bt*.72;
  } else if (id === 'vhs') {
    x.font = `${8*u}px VT323, monospace`; x.fillStyle = '#fff'; x.shadowColor = 'rgba(40,60,255,.9)'; x.shadowOffsetX = .5*u; x.textAlign = 'left';
    x.fillText('PLAY', 5*u, 10*u); x.beginPath(); x.moveTo(20*u,5.4*u); x.lineTo(24*u,7.9*u); x.lineTo(20*u,10.2*u); x.fill();
    fit(x, ev.name.toUpperCase(), '$ VT323, monospace', 7.6*u, 88*u); x.fillText(ev.name.toUpperCase(), 5*u, h-12.5*u);
    const H = ev.time ? ev.time.getHours() : 20, M = ev.time ? ev.time.getMinutes() : 24; x.font = `${8*u}px VT323, monospace`; x.fillText(`${H<12?'AM':'PM'} ${H%12||12}:${String(M).padStart(2,'0')}  ${MON[d.getMonth()]}. ${dd} ${yy}`, 5*u, h-5.5*u);
  } else if (id === 'bw') {
    const b = 6.2*u; x.fillStyle = '#0a0a0b'; x.fillRect(0,0,w,b); x.fillRect(0,h-b*1.5,w,b*1.5); x.fillRect(0,0,2.4*u,h); x.fillRect(w-2.4*u,0,2.4*u,h);
    x.fillStyle = '#f1efe9'; x.textAlign = 'left'; fit(x, ev.name, '600 $ '+F, 3.9*u, 62*u); x.fillText(ev.name, 4*u, h-b*.52); x.textAlign = 'right'; x.font = `500 ${3.2*u}px ${F}`; x.fillStyle = '#aaa79f'; x.fillText(`${dd}.${mm}.${yy}`, w-4*u, h-b*.54); by = 1.5*u; bx = w-4*u;
  } else if (id === 'dream') {
    x.shadowColor = 'rgba(190,40,120,.55)'; x.shadowBlur = 3*u; x.fillStyle = '#fff'; x.textAlign = 'center'; fit(x, ev.name, '600 $ Fredoka, Figtree, system-ui, sans-serif', 8.2*u, 88*u); x.fillText(ev.name, w/2, h-9.5*u);
    x.font = `600 ${3.4*u}px ${F}`; x.fillText(long, w/2, h-4.6*u);
  } else {
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 1.6*u; x.fillStyle = '#fff'; x.textAlign = 'left'; const z = fit(x, ev.name, '700 $ '+F, 4.9*u, 60*u); x.fillText(ev.name, 5*u, base);
    x.textAlign = 'right';
    if (id === 'film') { x.font = `${8.2*u}px VT323, monospace`; x.fillStyle = '#ff9a3c'; x.shadowColor = '#ff4a00'; x.shadowBlur = 2.2*u; x.fillText(`'${yy.slice(2)} ${mm} ${dd}`, w-5*u, base); }
    else { x.font = `500 ${3.8*u}px ${F}`; x.fillText(`${d.getDate()} ${MON[d.getMonth()]} ${yy}`, w-5*u, base); }
  }
  /* supplier mark */
  if (!onPaper) { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 1.4*u; x.shadowOffsetX = 0; } else { x.shadowColor = 'transparent'; }
  if (ev.logo) { const k = Math.min((onPaper?24:26)*u/ev.logo.width, (onPaper?11:id==='cine'?h*.05:id==='bw'?4*u:9*u)/(ev.logo.height)*(onPaper?u:id==='cine'||id==='bw'||id==='x'?1:1)); const lw = ev.logo.width*k, lh = ev.logo.height*k; x.drawImage(ev.logo, id==='cine' ? (w-lw)/2 : bx-lw, by, lw, lh); }
  else if (ev.brand) { x.textAlign = id==='cine' ? 'center' : 'right'; x.fillStyle = bcol; fit(x, ev.brand, '700 $ '+F, id==='bw' ? 3*u : 3.5*u, onPaper ? 30*u : 48*u); x.fillText(ev.brand, id==='cine' ? w/2 : bx, by + (onPaper ? 6*u : 3.2*u)); }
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
