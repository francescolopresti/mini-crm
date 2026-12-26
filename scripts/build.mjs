import { build } from 'esbuild';
import sharp from 'sharp';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const demo = process.argv.includes('--demo'), emu = process.argv.includes('--emulatore'), out = demo ? 'demo' : emu ? 'dist-test' : 'dist';
await rm(out, { recursive: true, force: true });
await mkdir(out + '/icons', { recursive: true });
const stub = { name: 'stub', setup(b) {
  if (demo) b.onResolve({ filter: /\/backend\.js$/ }, () => ({ path: path.resolve('test/backend-demo.js') }));
  if (emu) b.onResolve({ filter: /\/emulator\.js$/ }, () => ({ path: path.resolve('test/emulator.js') }));
  // Dipendenze facoltative di jsPDF non usate: fuori dal pacchetto.
  b.onResolve({ filter: /^(html2canvas|dompurify|canvg)$/ }, a => ({ path: a.path, namespace: 'vuoto' }));
  b.onLoad({ filter: /.*/, namespace: 'vuoto' }, () => ({ contents: 'export default null' }));
} };
await build({ entryPoints: { app: 'src/js/app.js' }, bundle: true, minify: true, splitting: true, format: 'esm', target: ['es2022', 'chrome100', 'safari16'], outdir: out, plugins: [stub], legalComments: 'none' });
await build({ entryPoints: ['src/css/app.css'], bundle: true, minify: true, outdir: out, loader: { '.woff2': 'file' }, assetNames: 'fonts/[name]-[hash]' });
const html = await readFile('src/index.html', 'utf8');
await writeFile(out + '/index.html', emu ? html.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080") : html);
await cp('src/manifest.webmanifest', out + '/manifest.webmanifest');
await cp('src/logo.svg', out + '/icons/logo.svg');
const svg = await readFile('src/logo.svg', 'utf8');
const square = Buffer.from(svg.replace('rx="11"', ''));
const png = (src, n, f) => sharp(src, { density: 900 }).resize(n, n).png().toFile(`${out}/icons/${f}`);
await png(Buffer.from(svg), 192, 'icon-192.png'); await png(Buffer.from(svg), 512, 'icon-512.png'); await png(square, 180, 'apple-touch-icon.png');
const inner = await sharp(square, { density: 900 }).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#0b4a63' } }).composite([{ input: inner }]).png().toFile(out + '/icons/maskable-512.png');
const files = (await readdir(out, { recursive: true, withFileTypes: true })).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name).slice(out.length + 1).replaceAll('\\', '/'));
const hash = createHash('sha256'); for (const f of files.sort()) hash.update(f).update(await readFile(`${out}/${f}`));
await writeFile(out + '/sw.js', (await readFile('src/sw.js', 'utf8')).replace('__VERSION__', 'minicrm-' + hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...files.filter(f => f !== 'index.html')])));
await writeFile(out + '/.nojekyll', '');
console.log(out, 'pronto,', files.length, 'file');
