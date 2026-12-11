// Prepara las ilustraciones del gato (generadas con Artlist) para la web: recorte, tamaño y WebP.
// Uso: node scripts/arte.mjs /carpeta/con/los/png
import sharp from 'sharp';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const POSES = ['guia', 'toca', 'celebra', 'animo', 'escucha', 'senala', 'duerme', 'saluda', 'cara'];
for (const pose of POSES) {
  if (!readdirSync(dir).includes(`${pose}.png`)) continue;
  const img = sharp(join(dir, `${pose}.png`)).trim({ threshold: 8 });
  await img.clone().resize({ width: 560, height: 560, fit: 'inside' }).webp({ quality: 86, alphaQuality: 92 }).toFile(`web/public/gato/${pose}.webp`);
  console.log(pose);
}
// Iconos de la app: la cara del gato sobre la noche, con una luna detrás.
for (const size of [180, 192, 512]) {
  const pad = Math.round(size * 0.14);
  const face = await sharp(join(dir, 'cara.png')).trim({ threshold: 8 }).resize({ width: size - pad * 2, height: size - pad * 2, fit: 'inside' }).toBuffer();
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#3b4090"/><stop offset="1" stop-color="#1c1f4a"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${size / 2}" cy="${size * 0.46}" r="${size * 0.36}" fill="#ffd166"/></svg>`);
  await sharp(bg).composite([{ input: face, gravity: 'south' }]).png().toFile(`web/public/icons/icon-${size}.png`);
}
console.log('iconos');
