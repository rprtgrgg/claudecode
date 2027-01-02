# Story director
Drop all the clips and photos from a day. It looks at stills from each clip, listens to what people said, finds three possible stories, picks one, writes the lines, and cuts it to music. Everything stays editable. It runs in the browser on a phone or a computer.

- **Needs a free Groq key** (Settings) to see the clips and write the story. Without one it makes a simple cut in time order.
- **What leaves the device:** small stills and the sound of the clips go to Groq. The videos do not.
- **Color looks:** ten built-in LUTs, or add any 3D `.cube` file.
- **Trending songs:** save without music, then add the song inside TikTok or YouTube, where it is licensed.

Never put a Groq key in these files.

## Files
`watch.js` reads clips, `groq.js` talks to Groq, `direct.js` is the director, `score.js` fits the music, `lut.js` the color, `draw.js` every frame, `app.js` the page.

## Music
Uwi, Biyahe, Tawa, Gabi and Tanaw were written for this app and are free to use. They were rendered with the FluidR3 GM SoundFont by Frank Wen (MIT license).
