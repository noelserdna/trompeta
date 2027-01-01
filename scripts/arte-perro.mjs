// Prepara las ilustraciones del perro yorkshire (generadas con ForgeGUI) para la web: recorte, tamaño y WebP.
// Los reflejos verdosos que salen en los pistones se pasan a dorado.
// Uso: node scripts/arte-perro.mjs /carpeta/con/los/png   (saluda.png… y bombardino/saluda.png…)
import sharp from 'sharp';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const POSES = ['toca', 'celebra', 'animo', 'escucha', 'senala', 'duerme', 'saluda', 'cara', 'come', 'corre', 'acecha', 'atrapa'];
const NO_HORN = ['cara', 'come', 'corre', 'acecha', 'atrapa'];

async function one(file, out) {
  const { data: d, info: { width: W, height: H } } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let i = 0; i < W * H; i++) {
    const [r, g, b] = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
    if (g > r + 18 && g > b + 18) {
      // Verde → dorado con la misma luz.
      const l = Math.min(1, (0.3 * r + 0.55 * g + 0.15 * b) / 225);
      d[i * 4] = Math.min(255, 70 + 200 * l); d[i * 4 + 1] = Math.min(255, 40 + 165 * l); d[i * 4 + 2] = Math.min(255, 8 + 60 * l * l);
    }
    if (d[i * 4 + 3] > 8) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  await sharp(d, { raw: { width: W, height: H, channels: 4 } }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .resize({ width: 560, height: 560, fit: 'inside' }).webp({ quality: 84, alphaQuality: 92 }).toFile(out);
  console.log(out);
}

mkdirSync('web/public/perro/bombardino', { recursive: true });
for (const pose of POSES) {
  await one(join(dir, `${pose}.png`), `web/public/perro/${pose}.webp`);
  if (!NO_HORN.includes(pose) && existsSync(join(dir, 'bombardino', `${pose}.png`))) await one(join(dir, 'bombardino', `${pose}.png`), `web/public/perro/bombardino/${pose}.webp`);
}
