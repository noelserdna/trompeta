// Prepara las ilustraciones del gato (generadas con Artlist) para la web: ojos verdes, recorte,
// tamaño, WebP y una copia de cada dibujo por color de trompeta, con el gato negro y con el naranja.
// Uso: node scripts/arte.mjs /carpeta/con/los/png   (saluda.png, saluda-esmoquin.png…)
//      node scripts/arte.mjs /carpeta bombardino       (los del bombardino, en su propia carpeta)
import sharp from 'sharp';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const euph = process.argv[3] === 'bombardino';
const OUT = `web/public/gato/${euph ? 'bombardino/' : ''}`;
const ORANGE = `web/public/gato/naranja/${euph ? 'bombardino/' : ''}`;
mkdirSync(OUT, { recursive: true });
mkdirSync(ORANGE, { recursive: true });
const POSES = ['toca', 'celebra', 'animo', 'escucha', 'senala', 'duerme', 'saluda', 'cara', 'come', 'corre', 'acecha', 'atrapa'];
const NO_HORN = ['cara', 'come', 'corre', 'acecha', 'atrapa'];
const GREEN = ['come', 'corre', 'acecha', 'atrapa']; // dibujadas ya con los ojos verdes
const SUITS = ['', '-esmoquin', '-abejita', '-pirata', '-astronauta'];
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

/** Zonas conectadas de los puntos que cumplen `test(p, r, g, b)`. */
function regions(d, W, H, test) {
  const m = new Uint8Array(W * H), out = [];
  for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 20 && test(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])) m[i] = 1;
  for (let s = 0; s < W * H; s++) {
    if (!m[s]) continue;
    const q = [s];
    m[s] = 0;
    for (let at = 0; at < q.length; at++) for (const k of [q[at] - 1, q[at] + 1, q[at] - W, q[at] + W]) if (m[k]) { m[k] = 0; q.push(k); }
    out.push(q);
  }
  return out; // de arriba abajo
}
// Reserva para el pelo que asoma donde la postura base no tiene gato: contorno, sombra, pelo y brillo.
const FUR = [[0, [30, 12, 6]], [14, [70, 28, 10]], [26, [176, 84, 24]], [36, [232, 128, 44]], [46, [250, 152, 62]], [60, [255, 186, 108]], [90, [255, 222, 176]], [256, [255, 250, 240]]];
/**
 * El mismo dibujo con el gato naranja, como lista de [punto, color, cuánto]. `tabby` es la postura base
 * atigrada, que encaja punto por punto con la negra (`base`): sin disfraz es todo el dibujo; con
 * disfraz se copia de ella lo que es gato y se respetan chistera, chaqueta y traje de abeja.
 */
function orangeFur(d, W, H, suit, base, tabby) {
  if (!suit) return Array.from({ length: W * H }, (_, i) => [i, tabby.subarray(i * 4, i * 4 + 3), 1]);
  const keep = new Uint8Array(W * H);
  for (const eye of regions(d, W, H, (r, g, b) => g > 90 && g > r * 1.15 && g > b * 1.3)) {
    if (eye.length < 250) continue;
    const xs = eye.map((p) => p % W), ys = eye.map((p) => (p / W) | 0);
    const [a, b, c, e] = [xs.reduce((m, v) => Math.min(m, v)), xs.reduce((m, v) => Math.max(m, v)), ys.reduce((m, v) => Math.min(m, v)), ys.reduce((m, v) => Math.max(m, v))];
    for (let y = c; y <= e; y++) for (let x = a; x <= b; x++) if (((x - (a + b) / 2) / ((b - a) / 2)) ** 2 + ((y - (c + e) / 2) / ((e - c) / 2)) ** 2 <= 1) keep[y * W + x] = 1;
  }
  if (suit === '-esmoquin') {
    for (const part of regions(d, W, H, (r, g, b) => b - r > 10 && b < 130)) if (part.length > 1500) { const z = grow(part, W, H, 4); for (let i = 0; i < W * H; i++) if (z[i] && d[i * 4 + 2] - d[i * 4] > 3) keep[i] = 1; }
    const band = regions(d, W, H, (r, g, b) => r > 120 && g < 80 && b < 90).find((p) => p.length > 400);
    const near = grow(band, W, H, 9);
    for (const part of regions(d, W, H, (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) < 14 && r > 22 && r < 150)) {
      if (part.length > 25000 || part.length < 150 || !part.some((p) => near[p])) continue;
      const z = grow(part, W, H, 5);
      for (let i = 0; i < W * H; i++) if (z[i]) keep[i] = 1;
    }
  }
  // El sombrero de pirata es negro sobre la cabeza negra: se distingue por el ribete dorado y la estrella.
  // Lo oscuro encima del ribete es la copa; lo de debajo se rellena desde la estrella hasta el contorno.
  if (suit === '-pirata') {
    let eyeTop = H;
    for (let i = 0; i < W * H; i++) if (keep[i]) { eyeTop = Math.floor(i / W); break; }
    const dark = (i) => d[i * 4 + 3] > 200 && Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < 115;
    for (const part of goldParts(d, W, H)) {
      if (part.px.length < 150 || part.px.length > 6000) continue;
      const xs = part.px.map((q) => q % W), ys = part.px.map((q) => (q / W) | 0);
      const my = ys.reduce((a, b) => a + b, 0) / ys.length;
      if (my > eyeTop) continue;
      const low = new Map();
      for (const q of part.px) { const x = q % W, y = (q / W) | 0; if (!(low.get(x) >= y)) low.set(x, y); }
      for (const [x, y0] of low) for (let y = y0; y >= 0; y--) {
        const i = y * W + x;
        if (d[i * 4 + 3] < 8) break;
        if (dark(i)) keep[i] = 1;
      }
    }
    // La estrella del sombrero: una mancha clara y redonda por encima de los ojos.
    const stars = regions(d, W, H, (r, g, b) => Math.min(r, g, b) > 165 && Math.max(r, g, b) - Math.min(r, g, b) < 45).filter((st) => {
      if (st.length < 200 || st.length > 700) return false;
      const xs = st.map((q) => q % W), ys = st.map((q) => (q / W) | 0);
      const w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
      return w / h > 0.6 && w / h < 1.7 && Math.max(...ys) < eyeTop;
    });
    for (const st of stars) {
      const fill = new Uint8Array(W * H), q = [];
      const ok = (k) => !fill[k] && dark(k) && Math.max(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]) > 20;
      const ring = grow(st, W, H, 5);
      for (let k = 0; k < W * H; k++) if (ring[k] && ok(k)) { fill[k] = 1; q.push(k); }
      for (let at = 0; at < q.length && q.length < 40000; at++) for (const k of [q[at] - 1, q[at] + 1, q[at] - W, q[at] + W]) if (ok(k)) { fill[k] = 1; q.push(k); }
      if (q.length >= 40000 || q.length < 2500) continue; // una mano o un brillo del metal no son el sombrero
      const z = grow(q, W, H, 3);
      for (let i = 0; i < W * H; i++) if (z[i] && dark(i)) keep[i] = 1;
      for (const p of st) keep[p] = 1;
    }
  }
  // El traje de abeja tiene rayas casi negras, pero marrones: se ve en la media de su alrededor.
  const brown = new Uint8Array(W * H);
  if (suit === '-abejita') for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
    let sum = 0, n = 0;
    for (let v = -4; v <= 4; v += 2) for (let u = -4; u <= 4; u += 2) {
      const q = ((y + v) * W + x + u) * 4;
      if (d[q + 3] > 200 && d[q] < 95) { sum += d[q] - d[q + 2]; n++; }
    }
    if (n > 5 && sum / n > 4.5) brown[y * W + x] = 1;
  }
  const out = [];
  for (let i = 0; i < W * H; i++) {
    if (!d[i * 4 + 3] || keep[i]) continue;
    const [r, g, b] = d.subarray(i * 4, i * 4 + 3);
    const cat = tabby[i * 4 + 3] > 200;
    const paint = tabby.subarray(i * 4, i * 4 + 3);
    const gap = Math.max(Math.abs(r - base[i * 4]), Math.abs(g - base[i * 4 + 1]), Math.abs(b - base[i * 4 + 2]));
    if (cat && !brown[i] && gap < (Math.max(r, g, b) < 95 ? 14 : 34)) { out.push([i, paint, 1]); continue; }
    if (brown[i]) continue;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    // El contorno tiene un reflejo azulado que también es pelo; el collar es más verde y más claro.
    const far = b >= r && mx < 75 ? (mx - mn) / 2.4 : mx - mn;
    const w = Math.max(0, Math.min(1, (13 - far) / 5)) * Math.max(0, Math.min(1, (95 - mx) / 15));
    if (!w) continue;
    // El disfraz de pirata quita el collar: donde la postura base tenía collar turquesa va pelo.
    const collar = suit === '-pirata' && paint[1] > paint[0] + 30 && paint[2] > paint[0] + 20;
    if (cat && !collar) { out.push([i, paint, w]); continue; }
    const l = (r + g + b) / 3;
    const k = FUR.findIndex(([v]) => v > l);
    const [[a, A], [z, Z]] = [FUR[k - 1], FUR[k]];
    out.push([i, A.map((v, j) => v + ((Z[j] - v) * (l - a)) / (z - a)), w]);
  }
  return out;
}

for (const pose of POSES) {
  const read = (f) => sharp(f).ensureAlpha().raw().toBuffer();
  if (!existsSync(join(dir, `${pose}.png`))) continue;
  const tabbyDir = join(dir, euph ? '../naranja/bombardino' : 'naranja');
  const tabby = await read(join(tabbyDir, `${pose}.png`));
  let base = null; // la postura negra sin disfraz, ya con los ojos verdes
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
    base ??= Buffer.from(d);
    // Si el disfraz cambia la postura, hay un dibujo atigrado hecho a propósito.
    const own = suit && existsSync(join(tabbyDir, `${pose}${suit}.png`)) ? await read(join(tabbyDir, `${pose}${suit}.png`)) : null;
    const fur = orangeFur(d, W, H, own ? '' : suit, base, own ?? tabby);
    const write = (data, path) => sharp(data, { raw: { width: W, height: H, channels: 4 } }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
      .resize({ width: 560, height: 560, fit: 'inside' }).webp({ quality: 84, alphaQuality: 92 }).toFile(path);
    const orange = Buffer.from(d);
    for (const [i, c, w] of fur) for (let k = 0; k < 3; k++) orange[i * 4 + k] = orange[i * 4 + k] * (1 - w) + c[k] * w;
    if (own || !suit) for (let i = 0; i < W * H; i++) orange[i * 4 + 3] = (own ?? tabby)[i * 4 + 3];
    await write(d, `${OUT}${pose}${suit}.webp`);
    await write(orange, `${ORANGE}${pose}${suit}.webp`);
    if (NO_HORN.includes(pose)) { console.log(pose + suit); continue; }

    const parts = goldParts(d, W, H, suit && suit !== '-esmoquin' ? near : null);
    const main = parts[0];
    const zone = grow(main.px, W, H, 26);
    // Con la trompeta van los trozos sueltos que la tocan (los que separan los dedos), no la estrella.
    const horn = parts.filter((p) => p === main || (zone[p.px[0]] && (p.px.length < 500 || suit))).flatMap((p) => p.px);
    near = grow(horn, W, H, 7);
    for (const [cat, folder] of [[d, OUT], [orange, ORANGE]]) for (const [color, ramp] of Object.entries(COLORS)) {
      const o = Buffer.from(cat);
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
      await write(o, `${folder}${pose}${suit}.${color}.webp`);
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
