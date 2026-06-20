#!/usr/bin/env node
/**
 * Convierte las fotos grandes del landing a WebP redimensionado (sharp).
 * Reporta el tamaño antes/después. Idempotente: regenera los .webp.
 *
 *   npm run optimize:images
 */
import sharp from 'sharp';
import { statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');

const targets = [
  { src: 'chico.png', out: 'chico.webp', maxSize: 1400, quality: 80 },
  { src: 'chica.png', out: 'chica.webp', maxSize: 1400, quality: 80 },
];

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;

for (const t of targets) {
  const srcPath = join(publicDir, t.src);
  const outPath = join(publicDir, t.out);
  // Los PNG originales de alta resolución no se versionan (solo el .webp final).
  // Para regenerar, coloca el PNG fuente en public/ y vuelve a correr el script.
  if (!existsSync(srcPath)) {
    console.log(`(omitido) ${t.src} no existe — el .webp ya está versionado.`);
    continue;
  }
  const before = statSync(srcPath).size;
  await sharp(srcPath)
    .resize(t.maxSize, t.maxSize, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: t.quality })
    .toFile(outPath);
  const after = statSync(outPath).size;
  const saved = (100 - (after / before) * 100).toFixed(0);
  console.log(`${t.src} (${kb(before)}) -> ${t.out} (${kb(after)})  -${saved}%`);
}

// ── Iconos PWA a partir de logobg.png ──────────────────────────────────────
const iconSrc = join(publicDir, 'logobg.png');
if (existsSync(iconSrc)) {
  const BG = { r: 2, g: 6, b: 23, alpha: 1 }; // #020617
  const icons = [
    { name: 'icon-192.png', size: 192, pad: 0.12 },
    { name: 'icon-512.png', size: 512, pad: 0.12 },
    { name: 'icon-maskable-512.png', size: 512, pad: 0.2 },
    { name: 'apple-touch-icon.png', size: 180, pad: 0.1 },
  ];
  for (const ic of icons) {
    const inner = Math.round(ic.size * (1 - ic.pad));
    const logo = await sharp(iconSrc)
      .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toBuffer();
    await sharp({ create: { width: ic.size, height: ic.size, channels: 4, background: BG } })
      .composite([{ input: logo, gravity: 'center' }])
      .png()
      .toFile(join(publicDir, ic.name));
    console.log(`icono ${ic.name} (${ic.size}x${ic.size})`);
  }
}
