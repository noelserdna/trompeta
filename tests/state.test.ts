import { describe, expect, it } from 'vitest';
import { derive, levelDone, currentLevel, skillOpen, mastered, dueItems, type GameEvent } from '../web/src/state';
import { buildSession, SESSION_SIZE } from '../web/src/engine';
import { LEVELS, levelById, itemKey, missingPieces } from '../web/src/music/curriculum';
import { parseNote, midi } from '../web/src/music/notes';
import { valvesFor } from '../web/src/music/fingerings';
import { parseScore, badMeasures, shownAccidentals } from '../web/src/music/score';
import { PIECES } from '../src/pieces';

let n = 0;
const DAY = 86400000;
const T0 = new Date(2026, 11, 1, 17).getTime();
const ev = (type: GameEvent['type'], data: Record<string, unknown>, ts = T0 + n * 1000): GameEvent => ({ id: `e${n++}xxxxxx`, profile: 'laura1', ts, type, data });
const ans = (note: string, skill: string, ok = true, ts?: number, extra = {}) => ev('answer', { item: `${note}|${skill}`, ok, ms: 1500, helped: false, ...extra }, ts);

function rng(seed = 1) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

describe('currículo', () => {
  it('todas las notas existen y están en el registro de la trompeta', () => {
    for (const l of LEVELS) for (const id of l.notes) expect(() => valvesFor(parseNote(id)), `${l.id} ${id}`).not.toThrow();
  });
  it('empieza por Sol–Do y llega a la cromática en el mundo 5', () => {
    expect(LEVELS[0].notes).toEqual(['Sol4', 'Fa4']);
    const upTo5 = LEVELS.filter((l) => l.world <= 5).flatMap((l) => l.notes).map((x) => midi(parseNote(x)));
    for (let m = 60; m <= 72; m++) expect(upTo5, `midi ${m}`).toContain(m);
  });
  it('los niveles de pieza apuntan a compases que existen', () => {
    for (const l of LEVELS.filter((x) => x.piece)) {
      const p = PIECES.find((x) => x.id === l.piece!.id)!;
      // Con el ejemplo público faltan las piezas del profesor: esos niveles no se comprueban.
      if (!p && !PIECES.some((x) => x.id === 'christus-vincit')) continue;
      expect(p, l.id).toBeTruthy();
      expect(parseScore(p).measures.length).toBeGreaterThanOrEqual(l.piece!.to);
    }
  });
});

describe('partituras del profesor', () => {
  it.each(PIECES.map((p) => [p.id, p] as const))('%s cuadra con el compás', (_id, p) => {
    expect(badMeasures(parseScore(p))).toEqual([]);
  });
  it('la cromática sube 13 notas y baja 13', () => {
    const notes = parseScore(PIECES[0]).measures.flat().map((e) => midi(e.note!));
    expect(notes).toEqual([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 72, 71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61, 60]);
  });
  // Solo con las partituras reales (src/pieces.ts no está en el repositorio).
  it.skipIf(!PIECES.some((p) => p.id === 'christus-vincit'))('Christus Vincit solo usa Do, Re, Mi, Fa♯ y Sol', () => {
    const used = new Set(parseScore(PIECES.find((p) => p.id === 'christus-vincit')!).measures.flat().filter((e) => e.note).map((e) => midi(e.note!)));
    expect([...used].sort()).toEqual([60, 62, 64, 66, 67]);
  });
  it('la armadura ahorra el sostenido y el becuadro devuelve la nota', () => {
    const m = parseScore({ ...PIECES[0], score: 'Fa#4:q Fa4:q Fa4:q Fa#4:q' }).measures[0];
    expect(shownAccidentals(m, 1)).toEqual([null, 0, null, 1]);
    expect(shownAccidentals(m, 0)).toEqual([1, 0, null, 1]);
  });
});

describe('estado derivado de eventos', () => {
  it('es idempotente y no depende del orden de llegada', () => {
    const events = [ev('intro', { note: 'Sol4' }), ans('Sol4', 'leer'), ans('Sol4', 'leer', false), ans('Sol4', 'leer'), ev('session', { secs: 200 })];
    const a = derive(events);
    const b = derive([...events].reverse().concat(events));
    expect(b).toEqual(a);
    expect(a.sessions).toBe(1);
    expect(a.items['Sol4|leer']).toMatchObject({ right: 2, wrong: 1, streak: 1 });
  });
  it('dos dispositivos se suman sin pisarse', () => {
    const ipad = [ev('intro', { note: 'Sol4' }), ans('Sol4', 'leer')];
    const movil = [ans('Sol4', 'leer'), ans('Fa4', 'leer')];
    const st = derive([...ipad, ...movil]);
    expect(st.items['Sol4|leer'].right).toBe(2);
    expect(st.items['Fa4|leer'].right).toBe(1);
  });
  it('abre pistones tras dos aciertos de lectura y completa el nivel', () => {
    let events = [ev('intro', { note: 'Sol4' }), ev('intro', { note: 'Fa4' }), ans('Sol4', 'leer')];
    expect(skillOpen(derive(events), 'Sol4', 'pistones')).toBe(false);
    events = [...events, ans('Sol4', 'leer')];
    expect(skillOpen(derive(events), 'Sol4', 'pistones')).toBe(true);
    const l = levelById('1-1')!;
    expect(levelDone(derive(events), l)).toBe(false);
    events = [...events, ans('Fa4', 'leer'), ans('Fa4', 'leer'), ans('Sol4', 'pistones'), ans('Sol4', 'pistones'), ans('Fa4', 'pistones'), ans('Fa4', 'pistones')];
    expect(levelDone(derive(events), l)).toBe(true);
    expect(currentLevel(derive(events)).id).toBe('1-2');
  });
  it('un fallo devuelve la nota a esta misma sesión y la ayuda no cuenta como dominio', () => {
    const st = derive([ans('Sol4', 'leer'), ans('Sol4', 'leer'), ans('Sol4', 'leer'), ev('session', {}), ans('Sol4', 'leer', false)]);
    expect(st.items['Sol4|leer'].due).toBe(st.sessions + 1);
    expect(st.items['Sol4|leer'].streak).toBe(0);
    const helped = derive([ans('Sol4', 'leer', true, undefined, { helped: true })]);
    expect(helped.items['Sol4|leer'].streak).toBe(0);
  });
  it('el repaso se cuenta en sesiones, no en días', () => {
    const base = [ans('Sol4', 'leer'), ans('Sol4', 'leer')];
    const st = derive(base);
    expect(st.items['Sol4|leer'].due).toBe(2);
    expect(dueItems(st)).toEqual([]);
    const later = derive([...base, ev('session', {}, T0 + 30 * DAY), ev('session', {}, T0 + 31 * DAY)]);
    expect(dueItems(later)).toEqual(['Sol4|leer']);
  });
  it('«dominada» exige acertar en frío dos días distintos', () => {
    const d = (k: number) => T0 + k * DAY;
    const events = [ans('Sol4', 'leer', true, d(0)), ans('Sol4', 'leer', true, d(0) + 5000), ans('Sol4', 'leer', true, d(1))];
    expect(mastered(derive(events), 'Sol4|leer')).toBe(false);
    expect(mastered(derive([...events, ans('Sol4', 'leer', true, d(3))]), 'Sol4|leer')).toBe(true);
  });
});

describe('composición de la sesión', () => {
  it('la primera sesión presenta Sol y Fa y enseña antes de preguntar', () => {
    const qs = buildSession(derive([]), { level: levelById('1-1')! }, rng());
    expect(qs[0]).toEqual({ kind: 'aprende', note: 'Sol4' });
    expect(qs[1]).toMatchObject({ kind: 'leer', note: 'Sol4', help: true });
    expect(qs[2]).toEqual({ kind: 'aprende', note: 'Fa4' });
    expect(qs.length).toBeGreaterThanOrEqual(8);
    expect(qs.length).toBeLessThanOrEqual(SESSION_SIZE);
    expect(qs.filter((q) => 'note' in q).every((q) => ['Sol4', 'Fa4'].includes((q as { note: string }).note))).toBe(true);
  });
  it('nunca presenta más de tres notas nuevas, aunque los deberes pidan la cromática entera', () => {
    const notes = 'Do4 Do#4 Re4 Re#4 Mi4 Fa4 Fa#4 Sol4 Sol#4 La4 La#4 Si4 Do5'.split(' ');
    const qs = buildSession(derive([]), { notes }, rng(3));
    expect(qs.filter((q) => q.kind === 'aprende')).toHaveLength(3);
  });
  it('mezcla repaso de niveles anteriores', () => {
    const past = ['Sol4', 'Fa4'].flatMap((x) => [ev('intro', { note: x }), ans(x, 'leer'), ans(x, 'leer'), ans(x, 'pistones'), ans(x, 'pistones')]);
    const st = derive([...past, ev('session', {}), ev('session', {}), ev('session', {})]);
    const qs = buildSession(st, { level: levelById('1-2')! }, rng(5));
    expect(qs.some((q) => 'note' in q && q.note === 'Sol4')).toBe(true);
    expect(qs.some((q) => q.kind === 'aprende' && q.note === 'Mi4')).toBe(true);
    expect(itemKey('Mi4', 'leer')).toBe('Mi4|leer');
  });
});

import { MAX_SAME } from '../web/src/engine';
describe('sesión en un nivel de una sola nota', () => {
  it('no repite la misma pregunta más de MAX_SAME veces ni tres veces seguidas', () => {
    // Perfil que ya conoce el mundo 1 y Fa♯, y entra en el nivel de Si♭ grave.
    const events: GameEvent[] = [];
    let ts = Date.now() - 5 * 86400000;
    const ev = (type: GameEvent['type'], data: Record<string, unknown>) => events.push({ id: `e${events.length}`, profile: 'p', ts: (ts += 60000), type, data });
    for (const n of ['Sol4', 'Fa4', 'Mi4', 'Re4', 'Do4', 'Fa#4', 'Si3', 'Sib3']) {
      ev('intro', { note: n });
      for (let i = 0; i < 3; i++) for (const sk of ['leer', 'pistones']) ev('answer', { item: `${n}|${sk}`, ok: true, ms: 1500, helped: false });
    }
    for (let s = 0; s < 6; s++) ev('session', { sid: `s${s}`, n: 12, secs: 100 });
    const st = derive(events);
    const level = levelById('3-2')!;
    for (let seed = 1; seed <= 25; seed++) {
      let x = seed;
      const rng = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
      const qs = buildSession(st, { level }, rng);
      const items = qs.map((q) => ('item' in q ? q.item : q.kind));
      const counts = new Map<string, number>();
      qs.forEach((q) => 'item' in q && counts.set(q.item, (counts.get(q.item) ?? 0) + 1));
      expect(Math.max(0, ...counts.values()), `semilla ${seed}: ${items.join(' ')}`).toBeLessThanOrEqual(MAX_SAME);
      for (let i = 2; i < items.length; i++) expect(items[i] === items[i - 1] && items[i] === items[i - 2], `semilla ${seed}: ${items.join(' ')}`).toBe(false);
      expect(qs.length).toBeGreaterThanOrEqual(8);
    }
  });
});

import { coins, REWARDS } from '../web/src/state';
describe('monedas del gato', () => {
  const day = new Date(2026, 11, 12, 10).getTime();
  const mk = (type: GameEvent['type'], data: Record<string, unknown>, n: number, ts = day): GameEvent => ({ id: `m${n}`, profile: 'p', ts: ts + n * 1000, type, data });
  it('pagan entero unas veces al día, luego algo menos hasta un tope, y vuelven a pagar al día siguiente', () => {
    const r = REWARDS.session!;
    const five = Array.from({ length: 5 }, (_, i) => mk('session', {}, i));
    expect(coins(derive(five))).toBe(r.coins * 3 + r.then! * 2);
    expect(coins(derive([...five, mk('session', {}, 9, day + 86400000)]))).toBe(r.coins * 4 + r.then! * 2);
    const many = Array.from({ length: 20 }, (_, i) => mk('session', {}, i));
    expect(coins(derive(many))).toBe(r.coins * r.perDay + r.then! * (r.max! - r.perDay));
    const pieces = Array.from({ length: 5 }, (_, i) => mk('piece', { piece: 'x', mode: 'pistones' }, i));
    expect(coins(derive(pieces))).toBe(REWARDS.piece!.coins * 3);
  });
  it('responder no da ni quita monedas', () => {
    expect(coins(derive([mk('answer', { item: 'Sol4|leer', ok: false }, 1), mk('answer', { item: 'Sol4|leer', ok: true }, 2)]))).toBe(0);
  });
  it('comprar dos veces lo mismo se cobra una, y ponerse algo no cuesta', () => {
    const ev = [...[0, 1, 2].map((i) => mk('played', {}, i)), mk('buy', { id: 'horn:negra', price: 20 }, 5), mk('buy', { id: 'horn:negra', price: 20 }, 6), mk('wear', { slot: 'horn', id: 'negra' }, 7), mk('feed', { id: 'leche', price: 2 }, 8)];
    const st = derive([...ev, ...ev]);
    expect(coins(st)).toBe(30 - 20 - 2);
    expect(st.owned).toEqual(['horn:negra']);
    expect(st.horn).toBe('negra');
  });
  it('un regalo se paga con las monedas propias y el regalo recibido se come gratis una vez', () => {
    const ev = [...[0, 1, 2].map((i) => mk('played', {}, i)), mk('gift', { to: 'otro', id: 'pescado', price: 3 }, 5), mk('feed', { id: 'tarta', price: 0, gift: 'v1' }, 6), mk('feed', { id: 'tarta', price: 0, gift: 'v1' }, 7)];
    const st = derive(ev);
    expect(coins(st)).toBe(30 - 3);
    expect(st.giftsEaten).toEqual(['v1']);
  });
});

describe('pasos de una partitura', () => {
  it('escuchar se apunta sin dar monedas ni terminar el nivel; pistones y trompeta, sí', () => {
    const heard = derive([ev('heard', { piece: 'christus-vincit:8-17', nb: 2 })]);
    expect(heard.pieceSteps['christus-vincit:8-17']).toEqual(['oir']);
    expect(heard.earned).toBe(0);
    expect(heard.piecesDone['christus-vincit:8-17']).toBeUndefined();
    const st = derive([ev('heard', { piece: 'cromatica-a' }), ev('piece', { piece: 'cromatica-a', mode: 'pistones' }), ev('piece', { piece: 'cromatica-a', mode: 'trompeta' }), ev('piece', { piece: 'escalera', mode: 'pistones' })]);
    expect(st.pieceSteps['cromatica-a']).toEqual(['oir', 'pistones', 'trompeta']);
    expect(st.lastPiece).toBe('cromatica-a');
  });
});

describe('niveles terminados', () => {
  it('un fallo al repasar una nota no vuelve a cerrar su nivel ni los siguientes', () => {
    const l1 = LEVELS[0];
    const right = l1.notes.flatMap((nt) => ['leer', 'pistones'].flatMap((sk) => [ev('answer', { item: itemKey(nt, sk as never), ok: true, ms: 1000 }), ev('answer', { item: itemKey(nt, sk as never), ok: true, ms: 1000 })]));
    const st = derive(right);
    expect(levelDone(st, l1)).toBe(true);
    const after = derive([...right, ev('answer', { item: itemKey(l1.notes[0], 'leer'), ok: false, ms: 1000 })]);
    expect(levelDone(after, l1)).toBe(true);
    expect(currentLevel(after).id).not.toBe(l1.id);
  });
  it('cambiar de clave sí vuelve a empezar los niveles de notas', () => {
    const l1 = LEVELS[0];
    const right = l1.notes.flatMap((nt) => ['leer', 'pistones'].flatMap((sk) => [ev('answer', { item: itemKey(nt, sk as never), ok: true, ms: 1000 }), ev('answer', { item: itemKey(nt, sk as never), ok: true, ms: 1000 })]));
    expect(levelDone(derive([...right, ev('clef', { clef: 'fa' })]), l1)).toBe(false);
  });
});

describe('Christus Vincit ganó la 2.ª casilla', () => {
  it('lo hecho con la numeración antigua cuenta en el trozo nuevo', () => {
    const st = derive([ev('piece', { piece: 'christus-vincit:7-16', mode: 'pistones' }), ev('heard', { piece: 'christus-vincit:16-24' }), ev('piece', { piece: 'christus-vincit:0-7', mode: 'trompeta' })]);
    expect(st.piecesDone['christus-vincit:8-17']).toBe(1);
    expect(st.pieceSteps['christus-vincit:17-25']).toEqual(['oir']);
    expect(st.piecesDone['christus-vincit:0-8']).toBe(1);
    expect(levelDone(st, levelById('2-2')!)).toBe(true);
    const nuevo = derive([ev('piece', { piece: 'christus-vincit:8-17', mode: 'pistones', nb: 2 })]);
    expect(nuevo.piecesDone['christus-vincit:8-17']).toBe(1);
  });
});


describe('familias sin las partituras privadas', () => {
  it('un nivel con una partitura que la familia no tiene se da por hecho', () => {
    const l = levelById('2-2')!;
    expect(l.kind).toBe('pieza');
    expect(levelDone(derive([]), l)).toBe(false);
    missingPieces.add(l.piece!.id);
    try {
      expect(levelDone(derive([]), l)).toBe(true);
    } finally {
      missingPieces.clear();
    }
  });
});
