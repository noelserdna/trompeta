// Detector de dificultades con reglas fijas: qué notas se cruzan y cuáles cuestan.
// Es puro y no necesita IA. La IA (si está activa) solo elige entre estos candidatos y los explica.
import { valvesFor, valvesLabel } from '../music/fingerings';
import { displayName, parseNote } from '../music/notes';
import { dayOf, type GameEvent, type State } from '../state';

export const WINDOW_DAYS = 21; // solo cuenta lo reciente: una confusión de hace un mes ya no dice nada
export const MIN_TIMES = 3; // mínimo de veces que se cruzan…
export const MIN_DAYS = 2; // …en días distintos, para no reaccionar a una mala tarde
const SLOW_MS = 4500; // mediana de los aciertos por encima de esto: la nota cuesta
const MIN_SLOW_SAMPLES = 5;

export interface Contraste {
  kind: 'contraste';
  key: string; // estable: identifica el refuerzo para saber si ya se hizo
  a: string; // nota pedida
  b: string; // nota con la que la confunde
  skills: ('leer' | 'pistones')[];
  times: number;
  days: number;
}

export interface Lenta {
  kind: 'lenta';
  key: string;
  note: string;
  skill: 'leer' | 'pistones';
  medianMs: number;
  samples: number;
}

export type Candidate = Contraste | Lenta;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** La nota conocida a la que corresponde lo que contestó: por nombre al leer, por pistones al digitar. */
function noteForAnswer(skill: string, gave: string, known: string[], asked: string): string | null {
  if (skill === 'leer') {
    const same = known.filter((k) => displayName(parseNote(k)) === gave && k !== asked);
    if (!same.length) return null;
    // Si hay dos con el mismo nombre (Do grave y Do agudo), la más cercana a la pedida.
    const m = parseNote(asked).octave;
    return same.sort((x, y) => Math.abs(parseNote(x).octave - m) - Math.abs(parseNote(y).octave - m))[0];
  }
  if (skill === 'pistones') {
    const same = known.filter((k) => k !== asked && valvesLabel(valvesFor(parseNote(k))) === gave);
    return same.length === 1 ? same[0] : null; // varias notas con los mismos pistones: no se sabe cuál pensó
  }
  return null;
}

export const pairKey = (a: string, b: string) => `contraste:${[a, b].sort().join('+')}`;

export function detect(events: GameEvent[], st: State, now = Date.now()): Candidate[] {
  const since = now - WINDOW_DAYS * 86400000;
  const known = st.introduced;
  const pairs = new Map<string, { a: string; b: string; times: number; days: Set<string>; skills: Set<'leer' | 'pistones'> }>();
  const fastOk = new Map<string, number[]>();

  for (const e of events) {
    if (e.type !== 'answer' || e.ts < since) continue;
    const d = e.data;
    if (d.seguido || d.helped) continue; // la lectura seguida y las respuestas con ayuda no dicen lo mismo
    const [note, skill] = String(d.item).split('|');
    if (skill !== 'leer' && skill !== 'pistones') continue;
    if (d.ok) {
      const ms = Number(d.ms);
      if (ms > 0 && ms < 30000) (fastOk.get(String(d.item)) ?? fastOk.set(String(d.item), []).get(String(d.item))!).push(ms);
      continue;
    }
    if (!d.gave) continue;
    const other = noteForAnswer(skill, String(d.gave), known, note);
    if (!other) continue;
    const key = pairKey(note, other);
    // Lo anterior al último refuerzo de esta pareja ya está trabajado.
    if (e.ts <= (st.refuerzosDone[key] ?? 0)) continue;
    const p = pairs.get(key) ?? { a: note, b: other, times: 0, days: new Set<string>(), skills: new Set<'leer' | 'pistones'>() };
    p.times++;
    p.days.add(dayOf(e.ts));
    p.skills.add(skill);
    pairs.set(key, p);
  }

  const out: Candidate[] = [];
  for (const [key, p] of pairs) {
    if (p.times >= MIN_TIMES && p.days.size >= MIN_DAYS) out.push({ kind: 'contraste', key, a: p.a, b: p.b, skills: [...p.skills].sort(), times: p.times, days: p.days.size });
  }
  for (const [item, list] of fastOk) {
    const [note, skill] = item.split('|') as [string, 'leer' | 'pistones'];
    const key = `lenta:${item}`;
    if (list.length < MIN_SLOW_SAMPLES || (st.refuerzosDone[key] ?? 0) > since) continue;
    const m = median(list.slice(-10));
    if (m > SLOW_MS) out.push({ kind: 'lenta', key, note, skill, medianMs: Math.round(m), samples: list.length });
  }
  // Lo más claro primero: las confusiones (más veces y más días) antes que la lentitud.
  const weight = (c: Candidate) => (c.kind === 'contraste' ? 1e9 + c.times * c.days : c.medianMs);
  return out.sort((x, y) => weight(y) - weight(x));
}
