// Extrae de Bravura (SIL OFL 1.1) los pocos glifos que usa la app y los deja como trazados SVG,
// para no cargar la fuente entera (323 KB) ni esperar a que llegue.
// Uso: node scripts/glifos.mjs /ruta/a/Bravura.otf
import opentype from 'opentype.js';
import { readFileSync, writeFileSync } from 'node:fs';

const GLYPHS = {
  clef: 0xe050, clefF: 0xe062, whole: 0xe0a2, half: 0xe0a3, black: 0xe0a4,
  flag8Up: 0xe240, flag8Down: 0xe241, flag16Up: 0xe242, flag16Down: 0xe243,
  flat: 0xe260, natural: 0xe261, sharp: 0xe262,
  restWhole: 0xe4e3, restHalf: 0xe4e4, restQuarter: 0xe4e5, rest8: 0xe4e6, rest16: 0xe4e7,
  dot: 0xe1e7, breath: 0xe4ce, tuplet3: 0xe883,
  time2: 0xe082, time3: 0xe083, time4: 0xe084,
};
const buf = readFileSync(process.argv[2]);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const out = {};
for (const [name, cp] of Object.entries(GLYPHS)) {
  const g = font.charToGlyph(String.fromCodePoint(cp));
  // 1000 unidades por em = 4 espacios de pentagrama; se escala a 1 espacio = 1 unidad.
  const path = g.getPath(0, 0, 4);
  const bb = path.getBoundingBox();
  out[name] = { d: path.toPathData(3), w: +(g.advanceWidth / font.unitsPerEm * 4).toFixed(3), x1: +bb.x1.toFixed(3), y1: +bb.y1.toFixed(3), x2: +bb.x2.toFixed(3), y2: +bb.y2.toFixed(3) };
}
writeFileSync('web/src/ui/glyphs.ts',
  `// Generado por scripts/glifos.mjs a partir de Bravura (Steinberg, licencia SIL OFL 1.1). No editar a mano.\n// Unidades: 1 = un espacio del pentagrama; el origen es la línea base del glifo.\nexport interface Glyph { d: string; w: number; x1: number; y1: number; x2: number; y2: number }\nexport const GLYPHS: Record<string, Glyph> = ${JSON.stringify(out, null, 1)};\n`);
console.log(Object.entries(out).map(([k, v]) => `${k} w=${v.w} bb=${v.x1},${v.y1},${v.x2},${v.y2}`).join('\n'));
