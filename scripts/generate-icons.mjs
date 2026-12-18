// Generuje ikony aplikacji z plików SVG w resources/ (npm run icons).
// Web: public/favicon.ico, public/favicon.svg, public/icons/*.png, public/manifest.webmanifest
// Android: mipmap-*/ic_launcher*.png (+ adaptive icon w mipmap-anydpi-v26)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const ROOT = new URL('../', import.meta.url);
const path = (p) => new URL(p, ROOT).pathname;
const svg = (name) => readFile(path(`resources/${name}.svg`));

const full = await svg('icon');
const foreground = await svg('icon-foreground');
const background = await svg('icon-background');
const monochrome = await svg('icon-monochrome');
/** Pełna ikona bez zaokrąglonych rogów (iOS zaokrągla sam). */
const square = Buffer.from(full.toString().replace('rx="32"', 'rx="0"'));

const png = (src, size) => sharp(src, { density: 600 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
/** Tło + pierwszy plan, czyli pełna ikona bez zaokrągleń (do maskowania przez system). */
const fullBleed = async (size) => sharp(await png(background, size)).composite([{ input: await png(foreground, size) }]).png().toBuffer();
const circle = async (size) => {
  // Ikona okrągła: środkowe 72/108 warstw adaptive, przycięte do koła.
  const inner = Math.round((size * 108) / 72);
  const off = Math.round((inner - size) / 2);
  const layered = await sharp(await fullBleed(inner)).extract({ left: off, top: off, width: size, height: size }).toBuffer();
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
  return sharp(layered).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
};
const write = async (p, buf) => {
  await mkdir(path(p).replace(/[^/]+$/, ''), { recursive: true });
  await writeFile(path(p), buf);
};

// --- Web ---
await write('public/favicon.svg', full);
await write('public/favicon.ico', await pngToIco(await Promise.all([16, 32, 48].map((s) => png(full, s)))));
await write('public/icons/icon-192.png', await png(full, 192));
await write('public/icons/icon-512.png', await png(full, 512));
await write('public/icons/maskable-512.png', await fullBleed(512));
await write('public/icons/apple-touch-icon.png', await png(square, 180));
await write(
  'public/manifest.webmanifest',
  JSON.stringify(
    {
      name: 'Tankopis',
      short_name: 'Tankopis',
      description: 'Dziennik pojazdu: tankowania, serwisy, naprawy, przeglądy',
      lang: 'pl',
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#FFFFFF',
      theme_color: '#1D9E75',
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    null,
    2,
  ) + '\n',
);

// --- Android ---
const res = 'android/app/src/main/res';
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(densities)) {
  const legacy = Math.round(48 * k);
  const layer = Math.round(108 * k);
  await write(`${res}/mipmap-${d}/ic_launcher.png`, await png(full, legacy));
  await write(`${res}/mipmap-${d}/ic_launcher_round.png`, await circle(legacy));
  await write(`${res}/mipmap-${d}/ic_launcher_foreground.png`, await png(foreground, layer));
  await write(`${res}/mipmap-${d}/ic_launcher_monochrome.png`, await png(monochrome, layer));
}
console.log('Ikony wygenerowane.');
