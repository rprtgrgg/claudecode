import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
const V = process.env.V || '1';
const out = process.argv[2] || 'dist';
mkdirSync(out + '/ort', { recursive: true }); mkdirSync(out + '/wasm', { recursive: true }); mkdirSync(out + '/fonts', { recursive: true }); mkdirSync(out + '/models', { recursive: true });
await build({ entryPoints: ['src/main.ts'], bundle: true, format: 'esm', target: 'chrome110', outfile: out + '/app.js', minify: true, sourcemap: false,
  splitting: false, logLevel: 'warning', loader: { '.wasm': 'file' } });
writeFileSync(out + '/index.html', readFileSync('index.html', 'utf8').replaceAll('__V__', V));
cpSync('styles.css', out + '/styles.css');
for (const f of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.asyncify.wasm', 'ort-wasm-simd-threaded.asyncify.mjs']) {
  const p = 'node_modules/onnxruntime-web/dist/' + f; if (existsSync(p)) cpSync(p, out + '/ort/' + f);
}
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) cpSync('node_modules/@mediapipe/tasks-vision/wasm/' + f, out + '/wasm/' + f);
for (const w of ['800', '900']) cpSync(`node_modules/@fontsource/montserrat/files/montserrat-latin-${w}-normal.woff2`, `${out}/fonts/montserrat-latin-${w}-normal.woff2`);
cpSync('models/pose_landmarker_lite.task', out + '/models/pose_landmarker_lite.task');
console.log('built', out, 'v' + V);
