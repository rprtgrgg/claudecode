import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
const V = process.env.V || '1';
const out = process.argv[2] || 'dist';
mkdirSync(out + '/wasm', { recursive: true }); mkdirSync(out + '/fonts', { recursive: true }); mkdirSync(out + '/models', { recursive: true });
await build({ entryPoints: ['src/main.ts'], bundle: true, format: 'esm', target: 'chrome110', outfile: out + '/app.js', minify: true, sourcemap: false,
  splitting: false, logLevel: 'warning', loader: { '.wasm': 'file' } });
writeFileSync(out + '/index.html', readFileSync('index.html', 'utf8').replaceAll('__V__', V));
cpSync('styles.css', out + '/styles.css');
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) cpSync('node_modules/@mediapipe/tasks-vision/wasm/' + f, out + '/wasm/' + f);
for (const w of ['800', '900']) cpSync(`node_modules/@fontsource/montserrat/files/montserrat-latin-${w}-normal.woff2`, `${out}/fonts/montserrat-latin-${w}-normal.woff2`);
cpSync('models/pose_landmarker_lite.task', out + '/models/pose_landmarker_lite.task');
console.log('built', out, 'v' + V);
if (process.env.TEST) { mkdirSync(out + '/test-lib', { recursive: true }); cpSync('node_modules/@huggingface/transformers/dist/transformers.min.js', out + '/test-lib/transformers.min.js'); }
