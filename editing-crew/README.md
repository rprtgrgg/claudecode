# Editing crew
A video editor for talking-head clips that runs in the browser. Drop a video; it cuts mistakes and pauses, frames your face, and adds captions, titles, cards, sounds and music. Everything stays editable. No server, nothing to install.

## Share it
Send people the link. Each person has their own settings, videos and Groq key, kept in their own browser. The Share button can also make a link that carries your style.

## Make your own copy
1. Copy this whole folder.
2. Open `config.js` in any text editor and change the name, color and starting style.
3. Put the folder online: drag it onto https://app.netlify.com/drop, or upload it to a GitHub repo and turn on Pages.
4. In `index.html`, change the `og:image` address to your own `preview.jpg` link.

It must be opened from a web address. Double-clicking `index.html` will not work.

Never put a Groq key in these files; anyone who opens the page could read it.

## Parts and licenses
Mediabunny (MPL-2.0), ONNX Runtime Web (MIT), Transformers.js (Apache-2.0, loaded only by the free listener), YuNet face finder (MIT), Bricolage Grotesque and Hanken Grotesk (OFL), music and sounds (CC0). See `licenses/`.
