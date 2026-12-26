// Rifinisce il progetto Android generato da Capacitor: versione, icone, niente backup né traffico in chiaro.
import { readFile, writeFile, rm } from 'node:fs/promises';
import sharp from 'sharp';
const n = Number(process.argv[2]) || 1, app = 'android/app', res = app + '/src/main/res';
const edit = async (f, fn) => { const a = await readFile(f, 'utf8'), b = fn(a); if (a === b) throw new Error('Nessuna modifica a ' + f); await writeFile(f, b); };
await edit(app + '/build.gradle', s => s.replace(/versionCode \d+/, 'versionCode ' + n).replace(/versionName "[^"]*"/, `versionName "1.0.${n}"`));
await edit(app + '/src/main/AndroidManifest.xml', s => s.replace('android:allowBackup="true"', 'android:allowBackup="false" android:fullBackupContent="false" android:usesCleartextTraffic="false"'));
const svg = await readFile('src/logo.svg', 'utf8'), square = Buffer.from(svg.replace('rx="11"', '')), glyph = Buffer.from(svg.replace(/<rect[^>]*>/, ''));
for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const dir = `${res}/mipmap-${d}`, r = x => Math.round(x * k);
  await sharp(Buffer.from(svg), { density: 600 }).resize(r(48)).png().toFile(dir + '/ic_launcher.png');
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${r(48)}" height="${r(48)}"><circle cx="50%" cy="50%" r="50%"/></svg>`);
  await sharp(await sharp(square, { density: 600 }).resize(r(48)).png().toBuffer()).composite([{ input: mask, blend: 'dest-in' }]).png().toFile(dir + '/ic_launcher_round.png');
  const g = await sharp(glyph, { density: 600 }).resize(r(66)).png().toBuffer();
  await sharp({ create: { width: r(108), height: r(108), channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: g }]).png().toFile(dir + '/ic_launcher_foreground.png');
}
await writeFile(res + '/values/ic_launcher_background.xml', '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0b4a63</color>\n</resources>\n');
await rm(res + '/drawable-v24/ic_launcher_foreground.xml', { force: true });
