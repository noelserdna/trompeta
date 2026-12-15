// Carril de ritmo: independiente de las notas, siempre sobre una sola nota.
// Cada «celda» es lo que cabe en uno o varios pulsos, con su sílaba rítmica.
import { clefNow, concertNames } from './instrumento';

export interface Cell {
  id: string;
  beats: number;
  onsets: number[]; // en pulsos desde el inicio de la celda
  syll: string;
  tokens: string; // figuras para dibujarla (sobre Si4)
  name: string;
}

const N = 'Si4';
export const CELLS: Record<string, Cell> = {
  q: { id: 'q', beats: 1, onsets: [0], syll: 'ta', tokens: `${N}:q`, name: 'negra' },
  ee: { id: 'ee', beats: 1, onsets: [0, 0.5], syll: 'ti-ti', tokens: `${N}:e ${N}:e`, name: 'dos corcheas' },
  r: { id: 'r', beats: 1, onsets: [], syll: 'sh', tokens: 'r:q', name: 'silencio de negra' },
  h: { id: 'h', beats: 2, onsets: [0], syll: 'ta-a', tokens: `${N}:h`, name: 'blanca' },
  w: { id: 'w', beats: 4, onsets: [0], syll: 'ta-a-a-a', tokens: `${N}:w`, name: 'redonda' },
  'h.': { id: 'h.', beats: 3, onsets: [0], syll: 'ta-a-a', tokens: `${N}:h.`, name: 'blanca con puntillo' },
  'q.e': { id: 'q.e', beats: 2, onsets: [0, 1.5], syll: 'tam-ti', tokens: `${N}:q. ${N}:e`, name: 'negra con puntillo y corchea' },
  er: { id: 'er', beats: 1, onsets: [0], syll: 'ti-(sh)', tokens: `${N}:e r:e`, name: 'corchea y silencio' },
  ssss: { id: 'ssss', beats: 1, onsets: [0, 0.25, 0.5, 0.75], syll: 'ti-ri-ti-ri', tokens: `${N}:s ${N}:s ${N}:s ${N}:s`, name: 'cuatro semicorcheas' },
  'e.s': { id: 'e.s', beats: 1, onsets: [0, 0.75], syll: 'tim-ri', tokens: `${N}:e. ${N}:s`, name: 'corchea con puntillo y semicorchea' },
  ttt: { id: 'ttt', beats: 1, onsets: [0, 1 / 3, 2 / 3], syll: 'tri-o-la', tokens: `${N}:te ${N}:te ${N}:te`, name: 'tresillo' },
};

export interface RhythmLevel {
  id: string;
  title: string;
  intro: string;
  fresh: string[]; // celdas nuevas
  patterns: string[][]; // cada patrón es un compás de 4 pulsos
}

export const RHYTHM_LEVELS: RhythmLevel[] = [
  { id: 'r1', title: 'El pulso', intro: 'El pulso es el corazón de la música. Cada negra dura un pulso: ta.', fresh: ['q'], patterns: [['q', 'q', 'q', 'q']] },
  { id: 'r2', title: 'Negra y corcheas', intro: 'Dos corcheas caben en un pulso: ti-ti.', fresh: ['ee'], patterns: [['q', 'q', 'ee', 'q'], ['ee', 'q', 'ee', 'q'], ['ee', 'ee', 'q', 'q']] },
  { id: 'r3', title: 'El silencio', intro: 'El silencio de negra dura un pulso sin sonido: sh.', fresh: ['r'], patterns: [['q', 'q', 'q', 'r'], ['q', 'r', 'ee', 'q'], ['ee', 'q', 'r', 'q']] },
  { id: 'r4', title: 'La blanca', intro: 'La blanca dura dos pulsos: ta-a.', fresh: ['h'], patterns: [['h', 'q', 'q'], ['q', 'q', 'h'], ['h', 'ee', 'q']] },
  { id: 'r5', title: 'La redonda', intro: 'La redonda llena el compás entero: cuatro pulsos.', fresh: ['w'], patterns: [['w'], ['h', 'h'], ['q', 'q', 'h']] },
  { id: 'r6', title: 'El puntillo', intro: 'El puntillo alarga la figura la mitad de lo que vale.', fresh: ['h.', 'q.e'], patterns: [['h.', 'q'], ['q.e', 'q', 'q'], ['q.e', 'h']] },
  { id: 'r7', title: 'Silencio de corchea', intro: 'Media palmada y medio silencio.', fresh: ['er'], patterns: [['q', 'er', 'q', 'q'], ['ee', 'er', 'ee', 'q'], ['er', 'q', 'er', 'q']] },
  { id: 'r8', title: 'Semicorcheas', intro: 'Cuatro semicorcheas en un pulso: ti-ri-ti-ri.', fresh: ['ssss', 'e.s'], patterns: [['ssss', 'q', 'ssss', 'q'], ['ee', 'ssss', 'q', 'q'], ['q', 'e.s', 'q', 'r']] },
  { id: 'r9', title: 'El tresillo', intro: 'Tres notas iguales en un pulso: tri-o-la.', fresh: ['ttt'], patterns: [['ttt', 'q', 'ttt', 'q'], ['q', 'ttt', 'q', 'q'], ['ttt', 'ttt', 'h']] },
];

/** La tercera línea: Si en clave de sol; en clave de fa es Re, que se guarda como Mi. */
export const onMiddleLine = (tokens: string) => (clefNow() === 'fa' ? tokens.replaceAll(N, 'Mi4') : clefNow() === 'faSib' ? tokens.replaceAll(N, 'Re4') : tokens);
/** Armadura que deja el pentagrama limpio en cada clave. */
export const plainKey = () => (concertNames() ? 2 : 0);
export const patternTokens = (p: string[]) => onMiddleLine(p.map((c) => CELLS[c].tokens).join(' '));
export const patternOnsets = (p: string[]): number[] => {
  const out: number[] = [];
  let t = 0;
  for (const c of p) {
    for (const o of CELLS[c].onsets) out.push(t + o);
    t += CELLS[c].beats;
  }
  return out;
};

export interface TapResult {
  ok: boolean;
  hits: number;
  total: number;
  meanOffset: number; // segundos; positivo = tarde
  extra: number;
}

/** Compara las palmadas con el patrón. `expected` y `taps` en segundos. */
export function judgeTaps(expected: number[], taps: number[], tolerance = 0.19): TapResult {
  const used = new Set<number>();
  let hits = 0;
  let sum = 0;
  for (const e of expected) {
    let best = -1;
    let dist = tolerance;
    taps.forEach((t, i) => {
      if (!used.has(i) && Math.abs(t - e) <= dist) {
        best = i;
        dist = Math.abs(t - e);
      }
    });
    if (best >= 0) {
      used.add(best);
      hits++;
      sum += taps[best] - e;
    }
  }
  const extra = taps.length - used.size;
  return { ok: hits === expected.length && extra <= 1, hits, total: expected.length, meanOffset: hits ? sum / hits : 0, extra };
}
