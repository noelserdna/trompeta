// Modelo de partitura: lo mínimo para los ejercicios del profesor y las piezas de la banda.
import { parseNote, shown, type Accidental, type Note } from './notes';
import { clefNow, concertNames } from './instrumento';

export type BaseDur = 'w' | 'h' | 'q' | 'e' | 's';
export interface Ev {
  note: Note | null; // null = silencio
  dur: BaseDur;
  dots: 0 | 1 | 2;
  triplet: boolean;
  breath: boolean; // respiración después de esta figura
  beats: number; // duración en negras
}
export interface ScoreSection {
  name: string;
  from: number;
  to: number;
  key?: number;
}
export interface Score {
  id: string;
  title: string;
  subtitle: string;
  group: 'escala' | 'pieza' | 'ritmo';
  key: number;
  time: [number, number];
  tempo: number;
  measures: Ev[][];
  sections?: ScoreSection[];
  instrument?: 'trompeta' | 'bombardino'; // sin valor = para los dos
  pickup?: boolean; // el primer compás es una anacrusa: va incompleto
  meters?: { at: number; time: [number, number] }[]; // cambios de compás, desde el compás `at`
}
export interface ScoreSource {
  id: string;
  title: string;
  subtitle: string;
  group: 'escala' | 'pieza' | 'ritmo';
  key: number;
  time: [number, number];
  tempo: number;
  score: string;
  sections?: ScoreSection[];
  instrument?: 'trompeta' | 'bombardino'; // sin valor = para los dos
  pickup?: boolean;
  meters?: { at: number; time: [number, number] }[];
}

const BASE_BEATS: Record<BaseDur, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };

export function parseEvent(token: string): Ev {
  const m = /^([A-Za-z#]+\d|r):(t?)([whqes])(\.{0,2})('?)$/.exec(token);
  if (!m) throw new Error(`Figura no válida: ${token}`);
  const dur = m[3] as BaseDur;
  const dots = m[4].length as 0 | 1 | 2;
  const triplet = m[2] === 't';
  let beats = BASE_BEATS[dur] * (dots === 1 ? 1.5 : dots === 2 ? 1.75 : 1);
  if (triplet) beats = (beats * 2) / 3;
  return { note: m[1] === 'r' ? null : parseNote(m[1]), dur, dots, triplet, breath: m[5] === "'", beats };
}

export function parseScore(src: ScoreSource): Score {
  const measures = src.score
    .split('|')
    .map((bar) => bar.trim().split(/\s+/).filter(Boolean).map(parseEvent));
  return { ...src, measures };
}

/** El compás que rige en un compás dado (las piezas pueden cambiar a 2/4 un momento). */
export function timeAt(score: Pick<Score, 'time' | 'meters'>, index: number): [number, number] {
  let t = score.time;
  for (const m of score.meters ?? []) if (m.at <= index) t = m.time;
  return t;
}
export const beatsAt = (score: Pick<Score, 'time' | 'meters'>, index: number): number => {
  const [n, d] = timeAt(score, index);
  return (n * 4) / d;
};

/** Compases cuya duración no cuadra con el compás (para las pruebas). La anacrusa puede ir corta. */
export function badMeasures(score: Score): number[] {
  return score.measures
    .map((m, i) => {
      const beats = m.reduce((s, e) => s + e.beats, 0), want = beatsAt(score, i);
      return (i === 0 && score.pickup ? beats > want + 1e-6 || beats <= 0 : Math.abs(beats - want) > 1e-6) ? i : -1;
    })
    .filter((i) => i >= 0);
}

const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // Fa Do Sol Re La Mi Si

/** Armadura que se ve: en clave de fa, dos sostenidos menos (o dos bemoles más). Negativa = bemoles. */
export const shownKey = (sharps: number): number => (concertNames() ? sharps - 2 : sharps);

/** Alteración de cada letra según la armadura que se ve (positiva, sostenidos; negativa, bemoles). */
export function keyAccidentals(key: number): number[] {
  const acc = [0, 0, 0, 0, 0, 0, 0];
  if (key > 0) SHARP_ORDER.slice(0, key).forEach((l) => (acc[l] = 1));
  if (key < 0) SHARP_ORDER.slice(key).forEach((l) => (acc[l] = -1)); // Si Mi La Re Sol Do Fa
  return acc;
}

/**
 * Qué alteración hay que dibujar delante de cada figura de un compás: la armadura manda,
 * una alteración dura todo el compás, y se pone becuadro para volver a la nota natural.
 */
export function shownAccidentals(measure: Ev[], sharps: number): (Accidental | null)[] {
  const base = keyAccidentals(shownKey(sharps));
  const state = new Map<string, number>();
  return measure.map((ev) => {
    if (!ev.note) return null;
    const n = shown(ev.note);
    const key = `${n.letter}/${n.octave}`;
    const current = state.has(key) ? state.get(key)! : base[n.letter];
    if (current === n.acc) return null;
    state.set(key, n.acc);
    return n.acc;
  });
}

export function keyForMeasure(score: Score, index: number): number {
  const sec = score.sections?.find((s) => index >= s.from && index < s.to);
  return sec?.key ?? score.key;
}

export interface TimedEv {
  ev: Ev;
  index: number; // posición global
  measure: number;
  start: number; // en negras desde el principio
}

export function timeline(score: Score, from = 0, to = score.measures.length): TimedEv[] {
  const out: TimedEv[] = [];
  let t = 0;
  let index = 0;
  score.measures.forEach((m, mi) => {
    for (const ev of m) {
      if (mi >= from && mi < to) out.push({ ev, index, measure: mi, start: t });
      if (mi >= from) t += ev.beats;
      index++;
    }
  });
  return out;
}

/** Recorta una partitura a unos compases (para trocear las piezas). */
export function excerpt(score: Score, from: number, to: number): Score {
  return {
    ...score,
    id: `${score.id}:${from}-${to}`,
    key: keyForMeasure(score, from),
    time: timeAt(score, from),
    pickup: from === 0 && score.pickup,
    meters: score.meters?.filter((m) => m.at > from && m.at < to).map((m) => ({ ...m, at: m.at - from })),
    measures: score.measures.slice(from, to),
    sections: score.sections
      ?.map((s) => ({ ...s, from: Math.max(0, s.from - from), to: Math.min(to - from, s.to - from) }))
      .filter((s) => s.to > s.from),
  };
}
