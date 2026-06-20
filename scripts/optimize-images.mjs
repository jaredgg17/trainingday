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
