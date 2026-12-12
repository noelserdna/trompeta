// Prepara las ilustraciones del gato (generadas con Artlist) para la web: ojos verdes, recorte,
// tamaño, WebP y una copia de cada dibujo por color de trompeta.
// Uso: node scripts/arte.mjs /carpeta/con/los/png   (saluda.png, saluda-esmoquin.png…)
//      node scripts/arte.mjs /carpeta bombardino       (los del bombardino, en su propia carpeta)
import sharp from 'sharp';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const euph = process.argv[3] === 'bombardino';
const OUT = `web/public/gato/${euph ? 'bombardino/' : ''}`;
mkdirSync(OUT, { recursive: true });
const POSES = ['toca', 'celebra', 'animo', 'escucha', 'senala', 'duerme', 'saluda', 'cara', 'come', 'corre', 'acecha', 'atrapa'];
const NO_HORN = ['cara', 'come', 'corre', 'acecha', 'atrapa'];
const GREEN = ['come', 'corre', 'acecha', 'atrapa']; // dibujadas ya con los ojos verdes
const SUITS = ['', '-esmoquin', '-abejita'];
// Degradado de cada trompeta, de la sombra al brillo.
const COLORS = {
  negra: ['#050509', '#2c2e40', '#e9edff'],
  plata: ['#30343f', '#a9b0bf', '#ffffff'],
  azul: ['#0a1f5c', '#2f7bea', '#d8f0ff'],
  rosa: ['#6d1846', '#f26fae', '#fff0f8'],
  roja: ['#4d0710', '#dc2f3a', '#ffe1d6'],
  arcoiris: null,
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hsv = (h, s, v) => [5, 3, 1].map((n) => { const k = (n + h / 60) % 6; return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); });

/** Zonas doradas conectadas: la mayor es la trompeta; las pequeñas de la cabeza, los ojos. */
function goldParts(d, W, H, limit) {
  const m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const [r, g, b, a] = d.subarray(i * 4, i * 4 + 4);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (a < 20 || mx < 45 || (mx - mn) / mx < 0.3 || r < g || g <= b || (limit && !limit[i])) continue;
    const h = (60 * (g - b)) / (mx - mn);
    if (h > 18 && h < 60) m[i] = 1;
  }
  const seen = new Uint8Array(W * H), parts = [];
  for (let s = 0; s < W * H; s++) {
    if (!m[s] || seen[s]) continue;
    const q = [s];
    seen[s] = 1;
    for (let at = 0; at < q.length; at++) {
      const p = q[at];
      for (const k of [p - 1, p + 1, p - W, p + W, p - W - 1, p - W + 1, p + W - 1, p + W + 1]) if (m[k] && !seen[k]) { seen[k] = 1; q.push(k); }
    }
    if (q.length > 12) parts.push({ px: q, top: Math.floor(s / W) });
  }
  return parts.sort((a, b) => b.px.length - a.px.length);
}
function grow(px, W, H, times) {
  const m = new Uint8Array(W * H);
  let edge = px;
  for (const p of px) m[p] = 1;
  for (let t = 0; t < times; t++) {
    const next = [];
    for (const p of edge) for (const k of [p - 1, p + 1, p - W, p + W]) if (k >= 0 && k < W * H && !m[k]) { m[k] = 1; next.push(k); }
    edge = next;
  }
  return m;
}

for (const pose of POSES) {
  let near = null; // dónde está la trompeta en el dibujo anterior: el traje de abeja también es amarillo
  for (const suit of SUITS) {
    const file = join(dir, `${pose}${suit}.png`);
    if (!existsSync(file)) continue;
    const { data: d, info: { width: W, height: H } } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // Ojos: de amarillo a verde (los disfraces ya vienen con ojos verdes).
    if (!euph && !suit && !GREEN.includes(pose)) for (const part of goldParts(d, W, H)) {
      if (part.px.length < 900 || part.px.length > 8000 || part.top > 440) continue;
      const zone = grow(part.px, W, H, 12);
      for (let i = 0; i < W * H; i++) if (zone[i] && d[i * 4] > d[i * 4 + 2] + 12 && d[i * 4 + 1] > d[i * 4 + 2]) {
        const mx = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), mn = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
        const c = hsv(108, mx ? ((mx - mn) / mx) * 0.95 : 0, (mx / 255) * 0.9);
        for (let k = 0; k < 3; k++) d[i * 4 + k] = c[k];
      }
    }
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 8) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const save = (data, name) => sharp(data, { raw: { width: W, height: H, channels: 4 } }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
      .resize({ width: 560, height: 560, fit: 'inside' }).webp({ quality: 84, alphaQuality: 92 }).toFile(`${OUT}${name}.webp`);
    await save(d, `${pose}${suit}`);
    if (NO_HORN.includes(pose)) { console.log(pose + suit); continue; }

    const parts = goldParts(d, W, H, suit === '-abejita' ? near : null);
    const main = parts[0];
    const zone = grow(main.px, W, H, 26);
    // Con la trompeta van los trozos sueltos que la tocan (los que separan los dedos), no la estrella.
    const horn = parts.filter((p) => p === main || (zone[p.px[0]] && (p.px.length < 500 || suit))).flatMap((p) => p.px);
    near = grow(horn, W, H, 7);
    for (const [color, ramp] of Object.entries(COLORS)) {
      const o = Buffer.from(d);
      for (const i of horn) {
        const l = Math.min(1, (0.3 * d[i * 4] + 0.55 * d[i * 4 + 1] + 0.15 * d[i * 4 + 2]) / 225);
        let c;
        if (ramp) {
          const [a, b, e] = ramp.map(rgb);
          const t = l < 0.65 ? l / 0.65 : (l - 0.65) / 0.35;
          const [p, q] = l < 0.65 ? [a, b] : [b, e];
          c = p.map((v, k) => v + (q[k] - v) * t);
        } else {
          const x = (i % W) - x0, y = ((i / W) | 0) - y0;
          c = hsv((((x + y) * 1.1) % 360 + 360) % 360, Math.min(0.8, 1.5 - l * 1.25), Math.min(1, 0.3 + l * 0.85));
        }
        for (let k = 0; k < 3; k++) o[i * 4 + k] = c[k];
      }
      await save(o, `${pose}${suit}.${color}`);
    }
    console.log(pose + suit);
  }
}
// Iconos de la app: la cara del gato sobre la noche, con una luna detrás.
if (!euph) for (const size of [180, 192, 512]) {
  const pad = Math.round(size * 0.14);
  const face = await sharp('web/public/gato/cara.webp').resize({ width: size - pad * 2, height: size - pad * 2, fit: 'inside' }).png().toBuffer();
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#3b4090"/><stop offset="1" stop-color="#1c1f4a"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${size / 2}" cy="${size * 0.46}" r="${size * 0.36}" fill="#ffd166"/></svg>`);
  await sharp(bg).composite([{ input: face, gravity: 'south' }]).png().toFile(`web/public/icons/icon-${size}.png`);
}
if (!euph) console.log('iconos');
