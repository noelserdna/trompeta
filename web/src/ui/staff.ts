// Pentagrama en SVG. Dos usos: una nota suelta y grande (preguntas) y una partitura con cursor.
import { GLYPHS } from './glyphs';
import { svg } from './dom';
import { bassStaff } from '../music/instrumento';
import { ledgerSteps, shown, staffStep, type Accidental, type Note } from '../music/notes';
import { beatsAt, keyForMeasure, shownAccidentals, shownKey, timeAt, type Ev, type Score } from '../music/score';

const INK = '#1b1b2f';
const ACC_GLYPH: Record<string, string> = { '1': 'sharp', '-1': 'flat', '0': 'natural' };

function glyph(name: string, x: number, y: number, s: number, fill = INK): SVGPathElement {
  return svg('path', { d: GLYPHS[name].d, transform: `translate(${x} ${y}) scale(${s})`, fill });
}

function staffLines(x1: number, x2: number, yBottom: number, s: number, width = 1.3): SVGElement[] {
  return [0, 1, 2, 3, 4].map((i) => svg('line', { x1, x2, y1: yBottom - i * s, y2: yBottom - i * s, stroke: INK, 'stroke-width': width }));
}

// Posiciones de la armadura en clave de sol; en clave de fa va todo una línea más abajo.
const SHARP_KEY_STEPS = [8, 5, 9, 6, 3, 7, 4]; // Fa♯ Do♯ Sol♯ Re♯…
const FLAT_KEY_STEPS = [4, 7, 3, 6, 2, 5, 1]; // Si♭ Mi♭ La♭ Re♭…
/** Línea a la que da nombre la clave: la segunda (Sol) o la cuarta (Fa). */
const clefStep = () => (bassStaff() ? 6 : 2);
const drawClef = (x: number, yBottom: number, s: number) => glyph(bassStaff() ? 'clefF' : 'clef', x, yBottom - (clefStep() * s) / 2, s);

/** Dibuja la armadura de una tonalidad guardada (en sostenidos de trompeta) tal como se lee. */
function drawKey(g: SVGElement, x: number, yBottom: number, s: number, sharps: number): number {
  const key = shownKey(sharps);
  const steps = key > 0 ? SHARP_KEY_STEPS : FLAT_KEY_STEPS;
  const down = bassStaff() ? 2 : 0;
  const n = Math.abs(key);
  for (let i = 0; i < n; i++) g.append(glyph(key > 0 ? 'sharp' : 'flat', x + i * s * 1.05, yBottom - ((steps[i] - down) * s) / 2, s));
  return n ? n * s * 1.05 + s * 0.5 : 0;
}

// ───────────────────────── Nota suelta ─────────────────────────

export interface SingleOptions {
  notes?: Note[]; // una o varias notas seguidas
  highlight?: number; // índice resaltado
  labels?: boolean; // nombres de ayuda junto a líneas y espacios
  guides?: boolean; // notas guía (Sol de la clave) marcadas
  showAccidentals?: boolean;
  colors?: (string | undefined)[];
  minStep?: number;
  maxStep?: number;
}

export interface SingleStaff {
  el: SVGSVGElement;
  yOf(step: number): number;
  stepAt(clientY: number): number;
  xOf(index: number): number;
  s: number;
}

/** Pentagrama grande con una o pocas notas en redondas/negras sin plica: lo que importa es la altura. */
export function renderNotes(opts: SingleOptions): SingleStaff {
  const s = 22;
  const notes = opts.notes ?? [];
  const minStep = Math.min(opts.minStep ?? -2, ...notes.map(staffStep)) - 1;
  const maxStep = Math.max(opts.maxStep ?? 10, ...notes.map(staffStep)) + 1;
  const padTop = 14 + Math.max(0, (maxStep - 8) * (s / 2));
  const yBottom = padTop + 4 * s + 6;
  const height = yBottom + Math.max(0, -minStep) * (s / 2) + 22;
  const clefW = s * 3.4;
  const gap = notes.length > 1 ? s * 3.4 : 0;
  const width = Math.max(opts.labels ? 290 : 250, clefW + s * 3 + Math.max(1, notes.length) * (notes.length > 1 ? gap : s * 5));
  const el = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'pentagrama', role: 'img' });
  el.style.width = '100%';
  el.style.maxHeight = '100%';
  const yOf = (step: number) => yBottom - (step * s) / 2;
  const xOf = (i: number) => (notes.length > 1 ? clefW + s * 1.8 + i * gap : clefW + (width - clefW) / 2 - s * 0.6);

  el.append(...staffLines(6, width - 6, yBottom, s, 1.6));
  el.append(drawClef(14, yBottom, s));
  el.append(svg('line', { x1: width - 6, x2: width - 6, y1: yOf(0), y2: yOf(8), stroke: INK, 'stroke-width': 1.6 }));

  if (opts.labels) {
    // Líneas a un lado y espacios al otro, para que los nombres no se pisen.
    const names = bassStaff() ? ['Sol', 'La', 'Si', 'Do', 'Re', 'Mi', 'Fa', 'Sol', 'La'] : ['Mi', 'Fa', 'Sol', 'La', 'Si', 'Do', 'Re', 'Mi', 'Fa'];
    names.forEach((n, i) => {
      const line = i % 2 === 0;
      const t = svg('text', { x: width - (line ? 12 : 46), y: yOf(i) + 5.5, 'text-anchor': 'end', 'font-size': 15, 'font-weight': 800, fill: line ? '#c26a00' : '#1f8a80' });
      t.textContent = n;
      el.append(svg('rect', { x: width - (line ? 40 : 76), y: yOf(i) - 8, width: 31, height: 16, rx: 8, fill: '#fff6df' }), t);
    });
  }
  if (opts.guides) {
    el.append(svg('circle', { cx: 14 + s * (bassStaff() ? 0.4 : 1.05), cy: yOf(clefStep()), r: s * 0.36, fill: 'none', stroke: '#2ec4b6', 'stroke-width': 3, opacity: 0.9 }));
  }

  notes.forEach((n, i) => {
    const step = staffStep(n);
    const x = xOf(i);
    const y = yOf(step);
    const color = opts.colors?.[i] ?? INK;
    const g = svg('g', { 'data-i': i, class: 'nota' });
    for (const ls of ledgerSteps(step)) g.append(svg('line', { x1: x - s * 0.45, x2: x + s * 1.62, y1: yOf(ls), y2: yOf(ls), stroke: INK, 'stroke-width': 1.8 }));
    if (opts.highlight === i) g.append(svg('ellipse', { cx: x + s * 0.6, cy: y, rx: s * 1.5, ry: s * 1.25, fill: '#ffd166', opacity: 0.55 }));
    const acc = shown(n).acc;
    if (acc !== 0 && opts.showAccidentals !== false) g.append(glyph(ACC_GLYPH[String(acc)], x - s * 1.25, y, s, color));
    g.append(glyph('whole', x - s * 0.25, y, s, color));
    el.append(g);
  });

  return {
    el,
    yOf,
    xOf,
    s,
    stepAt(clientY: number) {
      const r = el.getBoundingClientRect();
      const y = ((clientY - r.top) / r.height) * height;
      return Math.round((yBottom - y) / (s / 2));
    },
  };
}

// ───────────────────────── Partitura ─────────────────────────

export interface ScoreView {
  el: SVGSVGElement;
  /** Resalta la figura con ese índice global; -1 quita el cursor. */
  setCursor(index: number): void;
  mark(index: number, cls: 'bien' | 'casi' | ''): void;
  count: number;
}

interface Laid {
  ev: Ev;
  index: number;
  x: number;
  y: number;
  step: number;
  up: boolean;
  acc: Accidental | null;
  g: SVGGElement;
}

/** Segno: una S cruzada por una raya, con un punto a cada lado. */
function drawSegno(g: SVGElement, x: number, y: number, s: number): void {
  const t = svg('text', { x: x + s * 0.75, y, 'text-anchor': 'middle', 'font-size': s * 2.6, 'font-family': 'Georgia, serif', fill: INK });
  t.textContent = 'S';
  g.append(t, svg('line', { x1: x - s * 0.2, y1: y + s * 0.15, x2: x + s * 1.7, y2: y - s * 2.0, stroke: INK, 'stroke-width': s * 0.16 }));
  g.append(svg('circle', { cx: x - s * 0.05, cy: y - s * 1.35, r: s * 0.26, fill: INK }), svg('circle', { cx: x + s * 1.55, cy: y - s * 0.45, r: s * 0.26, fill: INK }));
}

const weight = (ev: Ev, acc: boolean) => 1 + Math.sqrt(ev.beats) * 0.9 + (acc ? 0.5 : 0);
const isBeamable = (ev: Ev) => !!ev.note && (ev.dur === 'e' || ev.dur === 's');

export function renderScore(score: Score, opts: { width?: number; s?: number; showTime?: boolean } = {}): ScoreView {
  const s = opts.s ?? 11;
  const W = opts.width ?? 1000;
  const sysH = s * 13.5;
  const marginX = 8;

  // Reparto de compases por sistema según lo «anchos» que son.
  const mWeights = score.measures.map((m, mi) => {
    const accs = shownAccidentals(m, keyForMeasure(score, mi));
    const meter = mi > 0 && String(timeAt(score, mi)) !== String(timeAt(score, mi - 1)) ? 0.8 : 0;
    const reps = (score.repeats ?? []).filter((r) => r.from === mi || r.to - 1 === mi).length * 0.9;
    return m.reduce((sum, ev, i) => sum + weight(ev, accs[i] !== null), 0) + 1 + meter + reps;
  });
  const maxW = (W / (s * 2.9)) | 0;
  const systems: number[][] = [];
  let cur: number[] = [];
  let acc = 0;
  mWeights.forEach((w, i) => {
    if (cur.length && acc + w > maxW) {
      systems.push(cur);
      cur = [];
      acc = 0;
    }
    cur.push(i);
    acc += w;
  });
  if (cur.length) systems.push(cur);

  const H = systems.length * sysH + s * 1.5;
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'partitura', role: 'img', 'aria-label': score.title });
  el.style.width = '100%';
  const byIndex: SVGGElement[] = [];
  const laidAll: (Laid & { sys: number })[] = [];
  let index = 0;
  const repeats = score.repeats ?? [];
  // Casillas de 1.ª y 2.ª vez: [primer compás, último compás, número].
  const endings: [number, number, number][] = [];
  for (const r of repeats) {
    if (r.first === undefined) continue;
    endings.push([r.first, r.to - 1, 1]);
    endings.push([r.to, r.to + (r.second ?? r.to - r.first) - 1, 2]);
  }
  const text = (g: SVGElement, x: number, y: number, str: string, size: number, anchor = 'start', style = '') => {
    const t = svg('text', { x, y, 'text-anchor': anchor, 'font-size': size, 'font-weight': 700, 'font-style': style, fill: INK });
    t.textContent = str;
    g.append(t);
  };

  systems.forEach((measures, si) => {
    const yBottom = si * sysH + s * 8.5;
    const yOf = (step: number) => yBottom - (step * s) / 2;
    const sys = svg('g', {});
    el.append(sys);
    const lines = staffLines(marginX, W - marginX, yBottom, s);
    sys.append(...lines);
    sys.append(drawClef(marginX + s * 0.5, yBottom, s));
    let x = marginX + s * 3.7;
    const key = keyForMeasure(score, measures[0]);
    x += drawKey(sys, x, yBottom, s, key);
    if (si === 0 && opts.showTime !== false) {
      sys.append(glyph(`time${score.time[0]}`, x, yOf(6), s), glyph(`time${score.time[1]}`, x, yOf(2), s));
      x += s * 2.4;
    }
    const total = measures.reduce((sum, mi) => sum + mWeights[mi], 0);
    const yVolta = yOf(8) - s * 3;
    let volta: { x: number; num: number; label: boolean } | null = null;
    const closeVolta = (x2: number, hook: boolean) => {
      if (!volta) return;
      const pts = [`${volta.x},${yVolta + s * 1.6}`, `${volta.x},${yVolta}`, `${x2},${yVolta}`, ...(hook ? [`${x2},${yVolta + s * 1.6}`] : [])];
      sys.append(svg('polyline', { points: pts.join(' '), fill: 'none', stroke: INK, 'stroke-width': 1.3 }));
      if (volta.label) text(sys, volta.x + s * 0.4, yVolta + s * 1.4, `${volta.num}.`, s * 1.25);
      volta = null;
    };
    const unit = (W - marginX - x) / Math.max(total, maxW * 0.55);
    let prevKey = key;

    measures.forEach((mi) => {
      const m = score.measures[mi];
      const mKey = keyForMeasure(score, mi);
      const section = score.sections?.find((sec) => sec.from === mi);
      if (section && section.name.length <= 2) {
        sys.append(svg('rect', { x: x - s * 0.2, y: yOf(8) - s * 4.2, width: s * 2, height: s * 2, fill: 'none', stroke: INK, 'stroke-width': 1.4, rx: 2 }));
        const t = svg('text', { x: x + s * 0.8, y: yOf(8) - s * 2.65, 'text-anchor': 'middle', 'font-size': s * 1.5, 'font-weight': 800, fill: INK });
        t.textContent = section.name;
        sys.append(t);
      }
      if (mKey !== prevKey) {
        x += s * 0.4 + drawKey(sys, x + s * 0.4, yBottom, s, mKey);
        prevKey = mKey;
      }
      // Cambio de compás a mitad de pieza (y la vuelta al de antes): se dibuja delante del compás.
      const mTime = timeAt(score, mi);
      if (mi > 0 && opts.showTime !== false && String(mTime) !== String(timeAt(score, mi - 1))) {
        sys.append(glyph(`time${mTime[0]}`, x + s * 0.5, yOf(6), s), glyph(`time${mTime[1]}`, x + s * 0.5, yOf(2), s));
        x += s * 2.2;
      }
      // Repetición «|:»: barra gruesa, fina y dos puntos.
      if (repeats.some((r) => r.from === mi)) {
        sys.append(svg('rect', { x: x + s * 0.1, y: yOf(8), width: s * 0.4, height: s * 4, fill: INK }));
        sys.append(svg('line', { x1: x + s * 0.8, x2: x + s * 0.8, y1: yOf(0), y2: yOf(8), stroke: INK, 'stroke-width': 1.3 }));
        sys.append(glyph('dot', x + s * 1.05, yOf(5), s), glyph('dot', x + s * 1.05, yOf(3), s));
        x += s * 1.4;
      }
      const ending = endings.find(([a]) => a === mi);
      if (ending) volta = { x: x + s * 0.15, num: ending[2], label: true };
      else if (!volta && mi === measures[0]) {
        const cont = endings.find(([a, b]) => a < mi && b >= mi);
        if (cont) volta = { x, num: cont[2], label: false };
      }
      if (score.jump?.segno === mi) drawSegno(sys, x + s * 0.4, yOf(8) - s * 1.2, s);
      const beatsPerBar = beatsAt(score, mi);
      const accs = shownAccidentals(m, mKey);
      const mWidth = mWeights[mi] * unit;
      const laid: Laid[] = [];
      let cx = x + unit * 0.6;
      const wholeRestBar = m.length === 1 && !m[0].note && m[0].beats >= beatsPerBar;
      m.forEach((ev, i) => {
        const w = weight(ev, accs[i] !== null) * unit;
        const g = svg('g', { 'data-i': index, class: 'nota' });
        sys.append(g);
        byIndex[index] = g;
        const nx = wholeRestBar ? x + mWidth / 2 - s * 0.6 : cx + (accs[i] !== null ? unit * 0.35 : 0);
        if (!ev.note) {
          const restName = { w: 'restWhole', h: 'restHalf', q: 'restQuarter', e: 'rest8', s: 'rest16' }[ev.dur];
          g.append(glyph(restName, nx, ev.dur === 'w' ? yOf(6) : yOf(4), s));
          for (let d = 0; d < ev.dots; d++) g.append(glyph('dot', nx + s * 1.5 + d * s * 0.6, yOf(5), s));
          laid.push({ ev, index, x: nx, y: yOf(4), step: 4, up: true, acc: null, g });
        } else {
          const step = staffStep(ev.note);
          const y = yOf(step);
          for (const ls of ledgerSteps(step)) g.append(svg('line', { x1: nx - s * 0.35, x2: nx + s * 1.55, y1: yOf(ls), y2: yOf(ls), stroke: INK, 'stroke-width': 1.3 }));
          if (accs[i] !== null) g.append(glyph(ACC_GLYPH[String(accs[i])], nx - s * 1.2, y, s));
          g.append(glyph(ev.dur === 'w' ? 'whole' : ev.dur === 'h' ? 'half' : 'black', nx, y, s));
          for (let d = 0; d < ev.dots; d++) g.append(glyph('dot', nx + s * (ev.dur === 'w' ? 2.0 : 1.5) + d * s * 0.6, step % 2 === 0 ? y - s / 2 : y, s));
          laid.push({ ev, index, x: nx, y, step, up: step < 4, acc: accs[i], g });
        }
        if (ev.breath) sys.append(glyph('breath', nx + w * 0.62, yOf(8) - s * 0.9, s * 1.15));
        cx += w;
        index++;
      });
      drawStems(laid, s, beatsPerBar);
      laid.forEach((l) => laidAll.push({ ...l, sys: si }));
      x += mWidth;
      const last = mi === score.measures.length - 1;
      const endRepeat = repeats.some((r) => r.to - 1 === mi);
      const thick = last || endRepeat;
      sys.append(svg('line', { x1: x - (thick ? s * 0.7 : 0), x2: x - (thick ? s * 0.7 : 0), y1: yOf(0), y2: yOf(8), stroke: INK, 'stroke-width': 1.3 }));
      if (endRepeat) sys.append(glyph('dot', x - s * 1.35, yOf(5), s), glyph('dot', x - s * 1.35, yOf(3), s));
      if (thick && !last) sys.append(svg('rect', { x: x - s * 0.35, y: yOf(8), width: s * 0.35, height: s * 4, fill: INK }));
      const endEnding = endings.find(([, b]) => b === mi);
      if (endEnding) closeVolta(x - s * 0.5, endEnding[2] === 1);
      else if (volta && mi === measures[measures.length - 1]) closeVolta(x, false);
      if (score.jump?.fine === mi) text(sys, x - s * 0.4, yOf(8) - s * 1.2, 'Fine', s * 1.3, 'end', 'italic');
      if (score.jump?.ds === mi) text(sys, x - s * 0.4, yOf(8) - s * 1.2, 'D.S. al Fine', s * 1.3, 'end', 'italic');
      if (last) {
        sys.append(svg('rect', { x: x - s * 0.35, y: yOf(8), width: s * 0.35, height: s * 4, fill: INK }));
        lines.forEach((l) => l.setAttribute('x2', String(x)));
      }
    });
  });

  // Ligaduras: un arco entre las dos cabezas, del lado contrario a las plicas; si cambia de línea, en dos trozos.
  laidAll.forEach((l, k) => {
    const n = laidAll[k + 1];
    if (!l.ev.tie || !l.ev.note || !n?.ev.note) return;
    const below = l.up;
    const off = below ? s * 0.9 : -s * 0.9;
    const arc = (x1: number, x2: number, y: number, parent: SVGElement) => {
      const bend = (below ? 1 : -1) * Math.min(s * 1.4, (x2 - x1) * 0.18);
      parent.append(svg('path', { d: `M${x1},${y} Q${(x1 + x2) / 2},${y + bend * 2} ${x2},${y} Q${(x1 + x2) / 2},${y + bend * 1.6} ${x1},${y}`, fill: INK, stroke: INK, 'stroke-width': 0.8 }));
    };
    const p1 = l.g.parentNode as SVGElement;
    if (l.sys === n.sys) arc(l.x + s * 1.3, n.x - s * 0.1, l.y + off, p1);
    else {
      arc(l.x + s * 1.3, W - marginX - s * 0.3, l.y + off, p1);
      arc(n.x - s * 2.2, n.x - s * 0.1, n.y + off, n.g.parentNode as SVGElement);
    }
  });

  let cursor = -1;
  return {
    el,
    count: index,
    setCursor(i) {
      if (cursor >= 0) byIndex[cursor]?.classList.remove('actual');
      cursor = i;
      if (i >= 0) byIndex[i]?.classList.add('actual');
    },
    mark(i, cls) {
      byIndex[i]?.classList.remove('bien', 'casi');
      if (cls) byIndex[i]?.classList.add(cls);
    },
  };
}

/** Plicas, corchetes y barras de unión de un compás. */
function drawStems(laid: Laid[], s: number, beatsPerBar: number): void {
  // Grupos de barrado: las corcheas sueltas se unen de cuatro en cuatro (medio compás);
  // todo lo demás (semicorcheas, tresillos, puntillos) se une por pulso.
  const groups: Laid[][] = [];
  let t = 0;
  let group: Laid[] = [];
  let groupKey = -1;
  const plainEighthBar = laid.every((l) => !l.ev.note || l.ev.dur !== 's') && laid.every((l) => !l.ev.triplet && l.ev.dots === 0);
  for (const l of laid) {
    const span = plainEighthBar ? beatsPerBar / 2 : 1;
    const k = Math.floor(t / span + 1e-6);
    if (isBeamable(l.ev)) {
      if (k !== groupKey && group.length) {
        groups.push(group);
        group = [];
      }
      groupKey = k;
      group.push(l);
    } else if (group.length) {
      groups.push(group);
      group = [];
    }
    t += l.ev.beats;
  }
  if (group.length) groups.push(group);
  const beamed = new Set<Laid>();

  for (const g of groups) {
    if (g.length < 2) continue;
    g.forEach((l) => beamed.add(l));
    const up = g.reduce((sum, l) => sum + l.step, 0) / g.length < 4;
    const sx = (l: Laid) => l.x + (up ? s * 1.14 : s * 0.06);
    const len = s * 3.3;
    let y1 = g[0].y + (up ? -len : len);
    let y2 = g[g.length - 1].y + (up ? -len : len);
    const maxSlope = s * 1.2;
    if (y2 - y1 > maxSlope) y2 = y1 + maxSlope;
    if (y1 - y2 > maxSlope) y2 = y1 - maxSlope;
    const x1 = sx(g[0]);
    const x2 = sx(g[g.length - 1]);
    const at = (x: number) => y1 + ((y2 - y1) * (x - x1)) / (x2 - x1 || 1);
    // Ninguna plica más corta que 2,6 espacios.
    let shift = 0;
    for (const l of g) {
      const d = up ? l.y - at(sx(l)) : at(sx(l)) - l.y;
      if (d < s * 2.6) shift = Math.max(shift, s * 2.6 - d);
    }
    y1 += up ? -shift : shift;
    y2 += up ? -shift : shift;
    const parent = g[0].g.parentNode as SVGElement;
    const th = s * 0.5 * (up ? 1 : -1);
    const beam = (xa: number, xb: number, off: number) =>
      svg('polygon', { points: `${xa},${at(xa) + off} ${xb},${at(xb) + off} ${xb},${at(xb) + off + th} ${xa},${at(xa) + off + th}`, fill: INK });
    parent.append(beam(x1, x2, 0));
    g.forEach((l, i) => {
      l.g.append(svg('line', { x1: sx(l), x2: sx(l), y1: l.y, y2: at(sx(l)), stroke: INK, 'stroke-width': 1.3 }));
      if (l.ev.dur === 's') {
        const off = s * 0.75 * (up ? 1 : -1);
        const next = g[i + 1];
        const prev = g[i - 1];
        if (next && next.ev.dur === 's') parent.append(beam(sx(l), sx(next), off));
        else if (!prev || prev.ev.dur !== 's') parent.append(beam(prev ? sx(l) - s : sx(l), prev ? sx(l) : sx(l) + s, off));
      }
    });
    if (g[0].ev.triplet) {
      const mx = (x1 + x2) / 2;
      parent.append(glyph('tuplet3', mx - s * 0.6, at(mx) + (up ? -s * 0.5 : s * 2.1), s * 0.95));
    }
  }

  for (const l of laid) {
    if (!l.ev.note || l.ev.dur === 'w' || beamed.has(l)) continue;
    const x = l.x + (l.up ? s * 1.14 : s * 0.06);
    const yEnd = l.y + (l.up ? -s * 3.4 : s * 3.4);
    l.g.append(svg('line', { x1: x, x2: x, y1: l.y, y2: yEnd, stroke: INK, 'stroke-width': 1.3 }));
    if (l.ev.dur === 'e' || l.ev.dur === 's') {
      const name = `flag${l.ev.dur === 'e' ? 8 : 16}${l.up ? 'Up' : 'Down'}`;
      l.g.append(glyph(name, x - s * 0.02, yEnd, s));
    }
    if (l.ev.triplet) l.g.append(glyph('tuplet3', l.x, l.y + (l.up ? -s * 4.4 : s * 5.6), s * 0.95));
  }
}
