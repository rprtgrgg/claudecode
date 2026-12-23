# HyperFrames trial (Dec 23, 2026)

`make_comp.py plan.json index.html clip.mp4` turns the editor's plan (cuts, zooms, captions, pop-ups, title,
end card) into a HyperFrames composition (HyperFrames 0.10.63, Apache-2.0; GSAP for animation).
Rendered the 54 s test clip with `npx hyperframes render --workers 3 --no-browser-gpu` on a 4-core cloud
machine: 107 s, 78 MB at the default "looks" quality (CRF 16), no sound levelling or sound effects.

Findings
- It needs Node 22.19+, headless Chrome and FFmpeg to make the final video, so it can't run from a web link
  in a buyer's browser. It suits the Windows desktop version (Chrome/Edge + FFmpeg on the PC) or a server.
- `hyperframes check` flagged the browser editor's captions as sitting where TikTok, Reels and Shorts put their
  own buttons and description. Its safe areas (TikTok clear band 12.5-65.6% of the height, Reels 14-65%,
  Shorts 15-65%) are now used by the browser editor (v4).
- Set HYPERFRAMES_NO_TELEMETRY=1 and DO_NOT_TRACK=1 when running it.
