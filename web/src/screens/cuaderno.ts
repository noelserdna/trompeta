// Mi cuaderno de piezas: los ejercicios de Daniel y las partituras de la banda. Una colección
// personal, sin rangos: lo que se gana aquí es música para tocar.
import { h, tap } from '../ui/dom';
import { hornIcon, button, screen, show, topBar } from '../ui/common';
import { renderScore } from '../ui/staff';
import { store } from '../store';
import { cachedHomework } from '../homework';
import { loadPieces } from '../pieces';
import { MAX_PLAY_MIDI } from '../music/curriculum';
import { midi } from '../music/notes';
import { excerpt, type Score } from '../music/score';
import type { PieceStep } from '../state';
import { pieza } from './pieza';
import { inicio } from './inicio';

interface Entry {
  score: Score;
  title: string;
  sub: string;
}

const stepInfo = (): [PieceStep, string | Node, string][] => [['oir', '👂', 'escuchada'], ['pistones', '🎹', 'con pistones'], ['trompeta', hornIcon(), 'tocada']];
const playableSteps = (s: Score) => stepInfo().filter(([id]) => id !== 'trompeta' || s.measures.flat().every((e) => !e.note || midi(e.note) <= MAX_PLAY_MIDI));
const done = (s: Score) => store.state.pieceSteps[s.id] ?? [];
const complete = (s: Score) => playableSteps(s).every(([id]) => done(s).includes(id));

/** Qué pieza queda desplegada, para encontrarla igual al volver de una de sus partes. */
let unfolded = '';

export async function cuaderno(): Promise<void> {
  const list = h('div', { class: 'lista-scroll cuaderno' }, h('p', { class: 'aviso-nube' }, 'Abriendo el cuaderno…'));
  show(screen(topBar('Mi cuaderno de piezas', () => void inicio()), list));
  const pieces = await loadPieces();
  if (!list.isConnected) return;
  if (!pieces.length) {
    list.replaceChildren(h('p', { class: 'aviso-nube' }, 'No he podido abrir el cuaderno. Hace falta conexión la primera vez. ', button('Reintentar', cuaderno, 'claro peque')));
    return;
  }
  const open = (e: Entry, tempo?: number) => pieza({ score: e.score, title: e.title, tempo, doneKey: e.score.id, onExit: () => void cuaderno() });

  /** Los primeros compases, para reconocerla de un vistazo. */
  const preview = (s: Score) => {
    const bars = s.measures.length > 1 && s.measures[0].length + s.measures[1].length <= 6 ? 2 : 1;
    return h('div', { class: 'muestra' }, renderScore(excerpt({ ...s, sections: undefined }, 0, bars), { width: 420, s: s.measures[0].length > 8 ? 7.5 : 10 }).el);
  };
  /** Los tres pasos: encendidos los que ya ha hecho. */
  const steps = (s: Score) => h('div', { class: 'pasitos' }, ...playableSteps(s).map(([id, icon, word]) => {
    const ok = done(s).includes(id);
    return h('span', { class: ok ? 'si' : '', 'aria-label': `${ok ? 'Ya' : 'Aún no'} ${word}` }, icon, ok ? h('i', {}, '✓') : null);
  }));
  const card = (e: Entry, cls = '', tempo?: number) => {
    const b = h('button', { class: `tarjeta pieza-card ${cls}`, 'data-pieza': e.score.id }, preview(e.score),
      h('div', { class: 'datos' }, h('b', {}, e.title), h('span', {}, e.sub), steps(e.score)),
      h('span', { class: 'abrir' }, done(e.score).length ? 'Seguir ▶' : 'Abrir ▶'));
    tap(b, () => open(e, tempo));
    return b;
  };

  const whole = (p: Score): Entry => ({ score: p, title: p.title, sub: p.subtitle });
  // Con anacrusa, el compás 0 es la nota suelta del principio y la numeración empieza en el siguiente.
  const barsLabel = (p: Score, from: number, to: number) => {
    const k = p.pickup ? 0 : 1;
    return `Compases ${Math.max(1, from + k)} a ${to - 1 + k}`;
  };
  const partsOf = (p: Score): Entry[] => (p.sections ?? []).map((s) => ({ score: excerpt(p, s.from, s.to), title: `${p.title} · ${s.name}`, sub: barsLabel(p, s.from, s.to) }));
  const all = pieces.flatMap((p) => [...partsOf(p), whole(p)]);

  // Lo que conviene abrir ahora: los deberes, lo último a medias o la primera sin terminar.
  const hw = store.profile ? cachedHomework(store.profile.id) : null;
  const hwId = hw?.piece ? (hw.from !== undefined ? `${hw.piece}:${hw.from}-${hw.to}` : hw.piece) : '';
  const homework = all.find((e) => e.score.id === hwId && !complete(e.score));
  const last = all.find((e) => e.score.id === store.state.lastPiece && !complete(e.score));
  const fresh = all.find((e) => !complete(e.score));
  const now = homework ?? last ?? fresh;
  const why = homework ? 'Son tus deberes de esta semana' : last ? 'La dejaste a medias' : 'Para empezar';

  const folder = (p: Score) => {
    const parts = partsOf(p);
    const ready = parts.filter((e) => complete(e.score)).length;
    const inner = h('div', { class: 'partes' }, ...parts.map((e) => card(e)), card({ ...whole(p), title: `${p.title} · entera`, sub: 'Todas las partes seguidas' }));
    const arrow = h('span', { class: 'abrir' });
    const head = h('button', { class: 'tarjeta pieza-card', 'data-carpeta': p.id }, preview(p),
      h('div', { class: 'datos' }, h('b', {}, p.title), h('span', {}, p.subtitle), h('span', { class: 'cuantas' }, `${parts.length} partes cortas${ready ? ` · ${ready} ${ready === 1 ? 'terminada' : 'terminadas'}` : ''}`)), arrow);
    const paint = () => {
      const isOpen = unfolded === p.id;
      inner.hidden = !isOpen;
      head.setAttribute('aria-expanded', String(isOpen));
      arrow.textContent = isOpen ? 'Cerrar ▲' : 'Ver partes ▼';
    };
    tap(head, () => {
      unfolded = unfolded === p.id ? '' : p.id;
      paint();
      if (unfolded) head.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    paint();
    return h('div', { class: 'carpeta' }, head, inner);
  };

  const group = (title: string, items: Score[]) => (items.length ? [h('h2', {}, title), ...items.map((p) => (p.sections?.length ? folder(p) : card(whole(p))))] : []);
  list.replaceChildren(
    ...(now ? [h('h2', {}, '👉 Sigue por aquí', h('small', {}, why)), card(now, 'ahora', now === homework ? hw?.tempo : undefined)] : []),
    ...group('🪜 Escalas', pieces.filter((p) => p.group === 'escala')),
    ...group('🎼 Piezas de la banda', pieces.filter((p) => p.group !== 'escala')),
  );
}
