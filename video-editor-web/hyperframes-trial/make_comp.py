# Turns the editor's plan into a HyperFrames composition (same cuts, zooms, captions, pop-ups, title, end card).
import json, sys, html
plan = json.load(open(sys.argv[1])); out = sys.argv[2]; src = sys.argv[3]
W, H = 1080, 1920; ACC = '#FFD400'
dur = plan['duration']
clips, tl = [], []
for i, p in enumerate([p for p in plan['parts'] if p['enabled']]):
    ln = p['s1'] - p['s0']
    z = p['zoom']; cx = (p['cx'] if z > 1.01 else 0.40) * 100; cy = (p['cy'] if z > 1.01 else 0.59) * 100
    clips.append(f'<video id="v{i}" class="clip" src="{src}" playsinline data-start="{p["t0"]:.3f}" data-duration="{ln:.3f}" data-media-start="{p["s0"]:.3f}" data-has-audio="true" '
                 f'style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:{cx:.1f}% {cy:.1f}%;transform:scale({z});filter:contrast(1.06) saturate(1.14)"></video>')
    if p['push'] > 0:
        tl.append(f'tl.fromTo("#v{i}", {{scale:{z}}}, {{scale:{z*(1+p["push"]):.4f}, duration:{ln:.3f}, ease:"none"}}, {p["t0"]:.3f});')
ec = plan['endCard']
if ec:
    clips.append(f'<img id="hold" class="clip" src="lastframe.jpg" data-start="{ec["t0"]:.3f}" data-duration="{ec["t1"]-ec["t0"]:.3f}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:contrast(1.06) saturate(1.14) brightness(.45)">')
    words = ec['text'].upper().split()
    spans = ''.join(f'<span class="ew" id="ew{k}">{html.escape(w)}</span> ' for k, w in enumerate(words))
    clips.append(f'<div id="end" class="clip" data-start="{ec["t0"]:.3f}" data-duration="{ec["t1"]-ec["t0"]:.3f}" style="position:absolute;left:0;right:0;top:{H*0.64}px;text-align:center"><div class="endtxt">{spans}</div></div>')
    for k in range(len(words)):
        tl.append(f'tl.from("#ew{k}", {{scale:0, duration:0.35, ease:"back.out(2.2)"}}, {ec["t0"]+0.2+k*0.09:.3f});')
for gi, g in enumerate(plan['captions']):
    if ec and g['t0'] >= ec['t0']: continue
    spans = ''.join(f'<span class="w{" strong" if w["strong"] else ""}" id="c{gi}_{k}">{html.escape(w["text"].upper())}</span> ' for k, w in enumerate(g['words']))
    clips.append(f'<div id="cap{gi}" class="clip cap" data-start="{g["t0"]:.3f}" data-duration="{g["t1"]-g["t0"]:.3f}"><div class="capin">{spans}</div></div>')
    tl.append(f'tl.from("#cap{gi} .capin", {{scale:0.8, opacity:0, duration:0.16, ease:"back.out(2.2)"}}, {g["t0"]:.3f});')
    for k, w in enumerate(g['words']):
        tl.append(f'tl.set("#c{gi}_{k}", {{className:"w on"}}, {w["t0"]:.3f}); tl.set("#c{gi}_{k}", {{className:"w{" strong" if w["strong"] else ""}"}}, {max(w["t1"], w["t0"]+0.12):.3f});')
for pi, p in enumerate(plan['pops']):
    side = 1 if p['side'] else -1
    clips.append(f'<div id="pop{pi}" class="clip pop" data-start="{p["t0"]:.3f}" data-duration="{p["t1"]-p["t0"]:.3f}" style="left:{W/2 + side*110}px"><div class="popin {"num" if p["kind"]=="number" else ""}">{html.escape(p["text"])}</div></div>')
    tl.append(f'tl.from("#pop{pi} .popin", {{scale:0, rotation:{side*-25}, duration:0.3, ease:"back.out(2.6)"}}, {p["t0"]:.3f});')
    tl.append(f'tl.to("#pop{pi} .popin", {{scale:0.6, opacity:0, duration:0.14}}, {p["t1"]-0.14:.3f});')
t = plan['title']
if t:
    clips.append(f'<div id="title" class="clip" data-start="{t["t0"]:.3f}" data-duration="{t["t1"]-t["t0"]:.3f}" style="position:absolute;left:0;right:0;top:170px;text-align:center"><div class="titlebox">{html.escape(t["text"].upper())}<div class="bar"></div></div></div>')
    tl.append(f'tl.from("#title .titlebox", {{y:-60, scale:0.7, opacity:0, duration:0.35, ease:"back.out(1.6)"}}, {t["t0"]:.3f});')
    tl.append(f'tl.from("#title .bar", {{scaleX:0, transformOrigin:"left center", duration:0.4, ease:"power3.out"}}, {t["t0"]+0.2:.3f});')
    tl.append(f'tl.to("#title .titlebox", {{y:-40, opacity:0, duration:0.25}}, {t["t1"]-0.25:.3f});')
clips.append(f'<div id="prog" class="clip" data-start="0" data-duration="{(ec["t0"] if ec else dur):.3f}" style="position:absolute;left:0;top:0;height:9px;width:100%;background:rgba(255,255,255,.22)"><div id="progfill" style="height:100%;width:100%;background:{ACC};transform-origin:left center"></div></div>')
tl.append(f'tl.fromTo("#progfill", {{scaleX:0}}, {{scaleX:1, duration:{(ec["t0"] if ec else dur):.3f}, ease:"none"}}, 0);')
doc = f'''<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width={W}, height={H}" />
<script src="gsap.min.js"></script>
<style>
@font-face {{ font-family: "Montserrat"; font-weight: 900; src: url(montserrat-latin-900-normal.woff2) format("woff2"); }}
* {{ margin:0; padding:0; box-sizing:border-box; }}
html, body {{ width:{W}px; height:{H}px; overflow:hidden; background:#000; font-family:"Montserrat", Arial, sans-serif; font-weight:900; }}
.cap {{ position:absolute; left:0; right:0; top:{int(H*0.72)}px; text-align:center; }}
.capin {{ display:inline-block; max-width:{int(W*0.88)}px; font-size:86px; line-height:1.15; color:#fff; -webkit-text-stroke:0; text-shadow:0 0 1px #000, 0 6px 18px rgba(0,0,0,.55);
  paint-order:stroke fill; }}
.w {{ padding:0 10px; border-radius:16px; -webkit-text-stroke:14px #000; paint-order:stroke fill; }}
.w.strong {{ color:{ACC}; }}
.w.on {{ background:{ACC}; color:#111; -webkit-text-stroke:0; }}
.pop {{ position:absolute; top:240px; transform:translateX(-50%); }}
.popin {{ display:inline-block; background:#fff; color:#111; font-size:104px; padding:12px 34px; border-radius:34px; border:7px solid #111; box-shadow:0 10px 24px rgba(0,0,0,.45); }}
.popin.num {{ background:{ACC}; font-size:150px; }}
.titlebox {{ display:inline-block; background:#fff; color:#111; font-size:70px; padding:22px 36px 30px; border-radius:20px; transform:rotate(-1.4deg); box-shadow:0 10px 30px rgba(0,0,0,.4); position:relative; }}
.titlebox .bar {{ position:absolute; left:0; right:0; bottom:0; height:14px; background:{ACC}; border-radius:7px; }}
.endtxt {{ font-size:96px; color:#fff; }}
.ew {{ display:inline-block; padding:0 14px; -webkit-text-stroke:14px #000; paint-order:stroke fill; }}
.ew:first-child {{ background:{ACC}; color:#111; -webkit-text-stroke:0; border-radius:18px; }}
</style></head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{dur:.3f}" data-width="{W}" data-height="{H}">
{chr(10).join(clips)}
</div>
<script>
window.__timelines = window.__timelines || {{}};
const tl = gsap.timeline({{ paused: true }});
{chr(10).join(tl)}
window.__timelines["main"] = tl;
</script>
</body></html>'''
open(out, 'w').write(doc)
print('clips', len(clips), 'tweens', len(tl))
