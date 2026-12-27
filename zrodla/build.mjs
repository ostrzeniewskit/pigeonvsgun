// Buduje dwie wersje: dist/artifact (pliki, three obok) i dist/golab-kontra-wiatrowka.html (jeden plik, PC + VR).
import { build } from 'esbuild'; import fs from 'node:fs';
const html = fs.readFileSync('src/index.html', 'utf8');
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist/artifact', { recursive: true }); fs.cpSync('src/js', 'dist/artifact/js', { recursive: true });
fs.writeFileSync('dist/artifact/index.html', html.replace('<!--SCRIPTS-->', () => `<script type="importmap">{"imports":{"three":"./js/lib/three.module.min.js"}}</script>\n<script type="module" src="js/main.js"></script>`));
fs.cpSync('src/media', 'dist/artifact/media', { recursive: true }); fs.mkdirSync('dist/artifact/js/lib'); for (const f of ['three.module.min.js', 'three.core.min.js']) fs.copyFileSync('node_modules/three/build/' + f, 'dist/artifact/js/lib/' + f);
const r = await build({ entryPoints: ['src/js/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2021', charset: 'utf8' });
const safe = s => s.replace(/<\/script/gi, '<\\/script'), peer = fs.readFileSync('node_modules/peerjs/dist/peerjs.min.js', 'utf8').replace(/\/\/# sourceMappingURL.*/, '');
fs.writeFileSync('dist/golab-kontra-wiatrowka.html', html.replace(/<!--DEMO-->[^]*?<!--\/DEMO-->\n/, '').replace('<!--SCRIPTS-->', () => `<script>${safe(peer)}</script>\n<script>${safe(r.outputFiles[0].text)}</script>`));
console.log(fs.statSync('dist/golab-kontra-wiatrowka.html').size);
