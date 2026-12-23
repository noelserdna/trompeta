// Composición de una sesión: poco nuevo, mucho ya sabido, y lo que toca repasar.
import { SKILLS, itemKey, type Level, type Skill } from './music/curriculum';
import { midi, parseNote } from './music/notes';
import { dueItems, getItem, skillOpen, type State } from './state';

export type Question =
  | { kind: 'aprende'; note: string }
  | { kind: Skill; note: string; item: string; help: boolean; retry?: boolean }
  | { kind: 'oido'; a: string; b: string }
  | { kind: 'direccion'; a: string; b: string }
  | { kind: 'seguido'; notes: string[] }
  | { kind: 'compara'; a: string; b: string; skills: Skill[] };

export interface Target {
  level?: Level;
  notes?: string[]; // deberes: notas elegidas por la familia
  review?: boolean;
  contrast?: { a: string; b: string; skills: Skill[] }; // refuerzo: dos notas que se cruzan
}

export const SESSION_SIZE = 12;
export const MAX_NEW = 3;
export const MAX_SAME = 3; // veces que una misma pregunta puede salir en una sesión

export type Rng = () => number;
const pick = <T>(arr: T[], rng: Rng): T => arr[Math.floor(rng() * arr.length)];
function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const skillQ = (note: string, skill: Skill, help = false): Question => ({ kind: skill, note, item: itemKey(note, skill), help });

export function buildSession(st: State, target: Target, rng: Rng = Math.random): Question[] {
  if (target.contrast) return buildContrast(st, target.contrast, rng);
  const focus = target.level?.notes ?? target.notes ?? [];
  const fresh = focus.filter((n) => !st.introduced.includes(n)).slice(0, MAX_NEW);
  const known = new Set([...st.introduced, ...fresh]);
  const focusKnown = focus.filter((n) => known.has(n));

  const head: Question[] = [];
  for (const n of fresh) head.push({ kind: 'aprende', note: n }, skillQ(n, 'leer', true));

  // Trabajo sobre las notas del objetivo: cada habilidad abierta que aún no lleva dos aciertos seguidos.
  const body: Question[] = [];
  for (const n of focusKnown) {
    for (const sk of SKILLS) {
      const isFresh = fresh.includes(n);
      const open = sk === 'leer' || (sk === 'pistones' && isFresh) || skillOpen(st, n, sk);
      if (!open) continue;
      const it = getItem(st, itemKey(n, sk));
      const times = it.streak >= 2 ? (it.due <= st.sessions ? 1 : 0) : sk === 'colocar' ? 1 : 2;
      for (let i = 0; i < times; i++) body.push(skillQ(n, sk));
    }
  }

  // Repaso de lo que toca, sin repetir lo que ya entra por el objetivo.
  const inBody = new Set(body.map((q) => ('item' in q ? q.item : '')));
  const review = dueItems(st).filter((k) => !inBody.has(k) && known.has(k.split('|')[0]));
  for (const k of review) {
    if (head.length + body.length >= SESSION_SIZE) break;
    const [note, skill] = k.split('|') as [string, Skill];
    body.push(skillQ(note, skill));
  }

  // Relleno fácil y distinto: oído, dirección y lectura seguida con notas conocidas.
  const pool = [...known];
  const fillers: Question[] = [];
  if (pool.length >= 2) {
    const pair = () => {
      const a = pick(pool, rng);
      const others = pool.filter((n) => midi(parseNote(n)) !== midi(parseNote(a)));
      return others.length ? ([a, pick(others, rng)] as const) : null;
    };
    const p1 = pair();
    const p2 = pair();
    if (p1) fillers.push({ kind: 'oido', a: p1[0], b: p1[1] });
    if (p2) fillers.push({ kind: 'direccion', a: p2[0], b: p2[1] });
  }
  const readable = pool.filter((n) => getItem(st, itemKey(n, 'leer')).streak >= 1 || getItem(st, itemKey(n, 'leer')).box >= 2);
  if (readable.length >= 3) {
    const len = Math.min(readable.length >= 5 ? 5 : 4, readable.length + 1);
    fillers.push({ kind: 'seguido', notes: Array.from({ length: len }, () => pick(readable, rng)) });
  }
  let mixed = shuffle(body, rng);
  if (mixed.length < SESSION_SIZE - head.length) {
    // Si queda corta se completa a medias entre las notas del objetivo y las demás conocidas, y nunca
    // con la misma pregunta más de MAX_SAME veces: en un nivel de una sola nota salía siempre la misma.
    const count = new Map<string, number>();
    const seen = (q: Question) => ('item' in q ? (count.get(q.item) ?? 0) : 0);
    const add = (q: Question) => 'item' in q && count.set(q.item, seen(q) + 1);
    [...head, ...mixed].forEach(add);
    const options = (notes: string[]) => notes.flatMap((n) => SKILLS.filter((sk) => sk === 'leer' || skillOpen(st, n, sk)).map((sk) => skillQ(n, sk)));
    const focusOpts = options(focusKnown);
    const otherOpts = options(pool.filter((n) => !focusKnown.includes(n)));
    let guard = 0;
    while (head.length + mixed.length + fillers.length < SESSION_SIZE && guard++ < 60) {
      const f = focusOpts.filter((q) => seen(q) < MAX_SAME);
      const o = otherOpts.filter((q) => seen(q) < MAX_SAME);
      const from = f.length && (!o.length || rng() < 0.5) ? f : o;
      if (!from.length) break;
      const q = { ...pick(from, rng) };
      add(q);
      mixed.push(q);
    }
  }
  mixed = mixed.slice(0, Math.max(0, SESSION_SIZE - head.length - fillers.length));
  // Los rellenos, repartidos; nunca dos veces seguidas el mismo ítem.
  fillers.forEach((f, i) => mixed.splice(Math.min(mixed.length, Math.floor(((i + 1) * mixed.length) / (fillers.length + 1))), 0, f));
  return [...head, ...spread(mixed)];
}

/**
 * Refuerzo de dos notas que se cruzan: primero las dos juntas, explicadas; después mezcladas pronto,
 * que es lo que enseña a distinguirlas. Lee siempre; pistones si ya están abiertos para las dos.
 */
export function buildContrast(st: State, c: { a: string; b: string; skills: Skill[] }, rng: Rng = Math.random): Question[] {
  const skills: Skill[] = ['leer'];
  if (c.skills.includes('pistones') || [c.a, c.b].every((n) => skillOpen(st, n, 'pistones'))) skills.push('pistones');
  const pool = [c.a, c.b].flatMap((n) => skills.map((sk) => skillQ(n, sk)));
  // Cada pregunta dos o tres veces, intercaladas y sin la misma nota dos veces seguidas.
  const rounds = skills.length > 1 ? 2 : 4;
  const list: Question[] = [];
  for (let r = 0; r < rounds; r++) list.push(...shuffle(pool, rng).map((q) => ({ ...q })));
  const out: Question[] = [{ kind: 'compara', a: c.a, b: c.b, skills }];
  while (list.length) {
    const prev = out[out.length - 1];
    const i = list.findIndex((q) => !('note' in prev) || !('note' in q) || q.note !== prev.note);
    out.push(...list.splice(i < 0 ? 0 : i, 1));
  }
  return out.slice(0, SESSION_SIZE);
}

/** Evita repetir el mismo ítem dos veces seguidas cuando hay alternativa. */
function spread(qs: Question[]): Question[] {
  const out = [...qs];
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1];
    const b = out[i];
    if ('item' in a && 'item' in b && a.item === b.item) {
      const j = out.findIndex((q, k) => k > i && !('item' in q && q.item === a.item));
      if (j > 0) [out[i], out[j]] = [out[j], out[i]];
      else {
        // No queda nada distinto por delante: se lleva hacia atrás, entre dos preguntas que no sean la misma.
        const same = (q: Question | undefined) => !!q && 'item' in q && q.item === a.item;
        const k = out.findIndex((q, m) => m > 0 && m < i - 1 && q.kind !== 'aprende' && out[m - 1].kind !== 'aprende' && !same(q) && !same(out[m - 1]));
        if (k > 0) out.splice(k, 0, ...out.splice(i, 1));
      }
    }
  }
  return out;
}

/** La pregunta más fácil disponible, para romper una racha de fallos. */
export function easyQuestion(st: State, avoid: string): Question | null {
  const best = Object.entries(st.items)
    .filter(([k, it]) => k !== avoid && it.box >= 3 && k.endsWith('|leer'))
    .sort((a, b) => b[1].box - a[1].box)[0];
  if (!best) return null;
  const [note, skill] = best[0].split('|') as [string, Skill];
  return skillQ(note, skill);
}
