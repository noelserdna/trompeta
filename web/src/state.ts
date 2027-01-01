// Estado de un perfil, derivado SIEMPRE del registro de eventos (solo-añadir). Función pura:
// los mismos eventos dan el mismo estado, se reciban en el orden que se reciban y aunque se repitan.
import { LEVELS, SKILLS, itemKey, missingPieces, type Level, type Skill } from './music/curriculum';

export interface GameEvent {
  id: string;
  profile: string;
  ts: number;
  type: 'intro' | 'answer' | 'session' | 'played' | 'piece' | 'heard' | 'clef' | 'sheet' | 'concert' | 'rhythm' | 'buy' | 'wear' | 'feed' | 'gift';
  data: Record<string, unknown>;
}

export interface Item {
  box: number; // 0 = nueva … 5 = muy sabida
  due: number; // número de sesión en que vuelve a tocar
  streak: number; // aciertos seguidos sin ayuda
  right: number;
  wrong: number;
  lastTs: number;
  lastMs: number;
  coldDays: string[]; // días en que se acertó «en frío» (primera del día, sin ayuda)
  confusedWith: Record<string, number>;
}

/** Los tres pasos de una partitura: escucharla, hacerla con los pistones y tocarla. */
export type PieceStep = 'oir' | 'pistones' | 'trompeta';

export interface State {
  items: Record<string, Item>;
  introduced: string[];
  sessions: number;
  sessionsByDay: Record<string, number>;
  secondsByDay: Record<string, number>;
  played: number; // veces que ha tocado de verdad al acabar una sesión
  playedNotes: Record<string, number>;
  piecesDone: Record<string, number>; // id del trozo → veces completado
  pieceSteps: Record<string, PieceStep[]>; // id del trozo → pasos hechos
  lastPiece: string; // la última partitura en la que hizo algo
  rhythmDone: Record<string, number>;
  refuerzosDone: Record<string, number>; // refuerzo del gato → cuándo se hizo por última vez
  levelsDone: string[]; // niveles de notas terminados alguna vez: un fallo al repasar no los vuelve a cerrar
  sheets: { ts: number; ok: number; total: number; piece: string }[];
  concerts: { ts: number; ok: number; total: number }[];
  earned: number; // monedas ganadas practicando
  spent: number; // monedas gastadas en el gato
  paidByDay: Record<string, number>; // «día|tipo» → veces que ya ha dado monedas
  owned: string[]; // disfraces y trompetas comprados
  suit: string; // disfraz puesto ('' = ninguno)
  horn: string; // color de la trompeta ('' = dorada)
  fedByDay: Record<string, number>;
  giftsEaten: string[]; // regalos de otros gatos ya comidos (id de la visita)
  lastTs: number;
}

/**
 * Monedas por practicar. Lo que más da es tocar la trompeta de verdad. No dependen de los aciertos
 * (equivocarse no cuesta nada). Las primeras `perDay` veces del día pagan entero; las lecciones y lo
 * tocado siguen pagando algo menos (`then`) hasta `max` veces, para que practicar mucho se note sin
 * premiar el atracón de pantalla.
 */
export const REWARDS: Partial<Record<GameEvent['type'], { coins: number; perDay: number; then?: number; max?: number }>> = {
  session: { coins: 5, perDay: 3, then: 2, max: 12 },
  played: { coins: 10, perDay: 3, then: 3, max: 12 },
  piece: { coins: 5, perDay: 3 },
  rhythm: { coins: 5, perDay: 2 },
  sheet: { coins: 10, perDay: 1 },
  concert: { coins: 20, perDay: 1 },
};
/** Lo que paga una actividad si ya se ha hecho `times` veces ese día. */
const pay = (type: GameEvent['type'], times: number): number => {
  const r = REWARDS[type];
  if (!r) return 0;
  if (times < r.perDay) return r.coins;
  return r.then && times < (r.max ?? r.perDay) ? r.then : 0;
};
export const coins = (st: State): number => Math.max(0, st.earned - st.spent);
/** Monedas que daría ahora mismo una actividad. */
export const rewardNow = (st: State, type: GameEvent['type']): number => pay(type, st.paidByDay[`${dayOf(Date.now())}|${type}`] ?? 0);

/** Sesiones que tarda en volver una nota según su caja: misma sesión → 1 → 2 → 4 → 8. */
export const INTERVALS = [0, 1, 2, 4, 8, 8];
export const FAST_MS = 3500; // respuesta «fluida» para darla por dominada

// Siempre la hora de España: el servidor corre en UTC y tiene que contar los mismos días que el iPad.
const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayOf = (ts: number) => DAY_FMT.format(ts);

export function emptyState(): State {
  return { items: {}, introduced: [], sessions: 0, sessionsByDay: {}, secondsByDay: {}, played: 0, playedNotes: {}, piecesDone: {}, pieceSteps: {}, lastPiece: '', rhythmDone: {}, refuerzosDone: {}, levelsDone: [], sheets: [], concerts: [], earned: 0, spent: 0, paidByDay: {}, owned: [], suit: '', horn: '', fedByDay: {}, giftsEaten: [], lastTs: 0 };
}

const newItem = (): Item => ({ box: 0, due: 0, streak: 0, right: 0, wrong: 0, lastTs: 0, lastMs: 0, coldDays: [], confusedWith: {} });

export function derive(events: GameEvent[]): State {
  const seen = new Set<string>();
  const sorted = events.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true))).sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  const st = emptyState();
  for (const e of sorted) apply(st, e);
  return st;
}

export function apply(st: State, e: GameEvent): void {
  const d = e.data;
  st.lastTs = Math.max(st.lastTs, e.ts);
  if (REWARDS[e.type]) {
    const key = `${dayOf(e.ts)}|${e.type}`;
    const times = st.paidByDay[key] ?? 0;
    st.earned += pay(e.type, times);
    st.paidByDay[key] = times + 1;
  }
  switch (e.type) {
    case 'buy': {
      const id = String(d.id);
      if (!st.owned.includes(id)) {
        st.owned.push(id);
        st.spent += Number(d.price) || 0;
      }
      break;
    }
    case 'wear':
      if (d.slot === 'suit') st.suit = String(d.id ?? '');
      else if (d.slot === 'horn') st.horn = String(d.id ?? '');
      break;
    case 'feed': {
      st.spent += Number(d.price) || 0;
      const day = dayOf(e.ts);
      st.fedByDay[day] = (st.fedByDay[day] ?? 0) + 1;
      if (d.gift && !st.giftsEaten.includes(String(d.gift))) st.giftsEaten.push(String(d.gift));
      break;
    }
    case 'gift':
      // Un regalo para el gato de otra cuenta: se paga con las monedas propias.
      st.spent += Number(d.price) || 0;
      break;
    case 'clef':
      // Cambia de clave: las notas están en otro sitio, así que leerlas y escribirlas empieza de nuevo.
      st.introduced = [];
      st.levelsDone = [];
      for (const key of Object.keys(st.items)) if (!key.endsWith('|pistones')) delete st.items[key];
      break;
    case 'intro': {
      const note = String(d.note);
      if (!st.introduced.includes(note)) st.introduced.push(note);
      break;
    }
    case 'answer': {
      const key = String(d.item);
      const it = (st.items[key] ??= newItem());
      const ok = !!d.ok;
      const helped = !!d.helped;
      const day = dayOf(e.ts);
      const cold = it.lastTs > 0 && dayOf(it.lastTs) !== day && !helped;
      if (ok) {
        it.right++;
        if (!helped) {
          it.streak++;
          it.box = Math.min(5, it.box + 1);
          if (cold && Number(d.ms) < FAST_MS * 2 && !it.coldDays.includes(day)) it.coldDays.push(day);
        }
      } else {
        it.wrong++;
        it.streak = 0;
        it.box = it.box >= 3 ? 2 : 1;
        if (d.gave) it.confusedWith[String(d.gave)] = (it.confusedWith[String(d.gave)] ?? 0) + 1;
      }
      // Un fallo vuelve siempre en la sesión siguiente, por muy sabida que estuviera la nota.
      it.due = st.sessions + (ok ? INTERVALS[it.box] : 1);
      it.lastTs = e.ts;
      it.lastMs = Number(d.ms) || 0;
      if (ok) {
        const note = key.split('|')[0];
        for (const l of LEVELS) if (l.kind === 'notas' && l.notes.includes(note) && !st.levelsDone.includes(l.id) && notesLearnt(st, l)) st.levelsDone.push(l.id);
      }
      break;
    }
    case 'session': {
      // Un refuerzo no cuenta como sesión para el repaso espaciado: si no, adelantaría todos los repasos.
      if (d.refuerzo) st.refuerzosDone[String(d.refuerzo)] = e.ts;
      else st.sessions++;
      const day = dayOf(e.ts);
      st.sessionsByDay[day] = (st.sessionsByDay[day] ?? 0) + 1;
      st.secondsByDay[day] = (st.secondsByDay[day] ?? 0) + Math.min(1200, Number(d.secs) || 0);
      break;
    }
    case 'played': {
      st.played++;
      for (const n of (d.notes as string[]) ?? []) st.playedNotes[n] = (st.playedNotes[n] ?? 0) + 1;
      const day = dayOf(e.ts);
      st.secondsByDay[day] = (st.secondsByDay[day] ?? 0) + Math.min(600, Number(d.secs) || 0);
      break;
    }
    case 'heard':
      pieceStep(st, renamedPiece(String(d.piece), d.nb), 'oir');
      break;
    case 'piece': {
      const piece = renamedPiece(String(d.piece), d.nb);
      st.piecesDone[piece] = (st.piecesDone[piece] ?? 0) + 1;
      pieceStep(st, piece, d.mode === 'trompeta' ? 'trompeta' : 'pistones');
      break;
    }
    case 'rhythm':
      st.rhythmDone[String(d.level)] = (st.rhythmDone[String(d.level)] ?? 0) + 1;
      break;
    case 'sheet':
      st.sheets.push({ ts: e.ts, ok: Number(d.ok), total: Number(d.total), piece: String(d.piece ?? '') });
      break;
    case 'concert':
      st.concerts.push({ ts: e.ts, ok: Number(d.ok), total: Number(d.total) });
      break;
  }
}

/**
 * Trozos de piezas que cambiaron de numeración. Christus Vincit ganó la 2.ª casilla (compás 8) el
 * 23-dic-2026: los compases desde el 7 se corren uno, y lo hecho antes cuenta en el trozo nuevo.
 * Los eventos nuevos llevan `nb: 2` (numeración 2) y no se tocan.
 */
export const PIECE_NUMBERING = 2;
export function renamedPiece(key: string, nb?: unknown): string {
  if (Number(nb) >= PIECE_NUMBERING) return key;
  const m = /^christus-vincit:(\d+)-(\d+)$/.exec(key);
  if (!m) return key;
  const shift = (x: number) => (x >= 7 ? x + 1 : x);
  return `christus-vincit:${shift(Number(m[1]))}-${shift(Number(m[2]))}`;
}

function pieceStep(st: State, piece: string, step: PieceStep): void {
  const done = (st.pieceSteps[piece] ??= []);
  if (!done.includes(step)) done.push(step);
  if (piece !== 'escalera') st.lastPiece = piece; // la escalera de pistones no es una partitura
}

export const getItem = (st: State, key: string): Item => st.items[key] ?? newItem();

/** Una habilidad se abre cuando la anterior de esa nota lleva dos aciertos seguidos. */
export function skillOpen(st: State, note: string, skill: Skill): boolean {
  const i = SKILLS.indexOf(skill);
  if (i === 0) return true;
  const prev = getItem(st, itemKey(note, SKILLS[i - 1]));
  return prev.streak >= 2 || prev.box >= 3;
}

/** Dominada de verdad: acertada en frío en dos días distintos y con respuesta fluida. */
export function mastered(st: State, key: string): boolean {
  const it = st.items[key];
  return !!it && it.coldDays.length >= 2 && it.lastMs > 0 && it.lastMs < FAST_MS && it.box >= 3;
}

export function levelDone(st: State, level: Level): boolean {
  if (level.kind === 'pieza' && missingPieces.has(level.piece!.id)) return true;
  if (level.kind === 'pieza') return (st.piecesDone[`${level.piece!.id}:${level.piece!.from}-${level.piece!.to}`] ?? 0) > 0;
  if (level.kind === 'escalera') return (st.piecesDone['escalera'] ?? 0) > 0;
  return st.levelsDone.includes(level.id) || notesLearnt(st, level);
}

/** Cada nota del nivel, leída y con pistones, lleva dos aciertos seguidos (o está bien sabida). */
function notesLearnt(st: State, level: Level): boolean {
  return level.notes.every((n) => (['leer', 'pistones'] as Skill[]).every((sk) => {
    const it = getItem(st, itemKey(n, sk));
    return it.streak >= 2 || it.box >= 3;
  }));
}

/** Avance de un nivel de notas, de 0 a 1, para pintar el mapa. */
export function levelProgress(st: State, level: Level): number {
  if (level.kind !== 'notas' || levelDone(st, level)) return levelDone(st, level) ? 1 : 0;
  const parts = level.notes.flatMap((n) => (['leer', 'pistones'] as Skill[]).map((sk) => Math.min(2, Math.max(getItem(st, itemKey(n, sk)).streak, getItem(st, itemKey(n, sk)).box >= 3 ? 2 : 0)) / 2));
  return parts.reduce((a, b) => a + b, 0) / parts.length;
}

/** El primer nivel sin terminar: por ahí va Laura. Los anteriores quedan abiertos para repasar. */
export function currentLevel(st: State): Level {
  return LEVELS.find((l) => !levelDone(st, l)) ?? LEVELS[LEVELS.length - 1];
}

export function levelOpen(st: State, level: Level): boolean {
  const cur = currentLevel(st);
  return LEVELS.indexOf(level) <= LEVELS.indexOf(cur);
}

/** Notas ya presentadas cuyos ítems toca repasar en esta sesión. */
export function dueItems(st: State): string[] {
  return Object.entries(st.items)
    .filter(([, it]) => it.due <= st.sessions)
    .sort((a, b) => a[1].box - b[1].box || a[1].lastTs - b[1].lastTs)
    .map(([k]) => k);
}
