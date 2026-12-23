import { describe, expect, it } from 'vitest';
import { derive, dayOf, type GameEvent } from '../web/src/state';
import { detect, pairKey } from '../web/src/analisis/detector';
import { currentRefuerzo } from '../web/src/analisis/refuerzo';
import { buildSession } from '../web/src/engine';

const DAY = 86400000;
const NOW = new Date(2026, 11, 20, 18).getTime();
let n = 0;
const ev = (type: GameEvent['type'], data: Record<string, unknown>, ts: number): GameEvent => ({ id: `r${n++}xxxxxxx`, profile: 'p1', ts, type, data });
const intro = (note: string) => ev('intro', { note }, NOW - 30 * DAY);
const wrong = (note: string, gave: string, daysAgo: number, skill = 'leer') => ev('answer', { item: `${note}|${skill}`, ok: false, ms: 2000, helped: false, gave }, NOW - daysAgo * DAY);
const base = ['Sol4', 'Fa4', 'Mi4', 'Re4', 'Do4'].map(intro);

describe('detector de confusiones', () => {
  it('encuentra Re/Do cuando se cruzan varias veces en días distintos', () => {
    const evs = [...base, wrong('Re4', 'Do', 1), wrong('Re4', 'Do', 2), wrong('Do4', 'Re', 2)];
    const c = detect(evs, derive(evs), NOW);
    expect(c[0]).toMatchObject({ kind: 'contraste', key: pairKey('Re4', 'Do4'), times: 3, days: 2 });
  });
  it('no salta con poca muestra ni con un solo día', () => {
    const evs = [...base, wrong('Re4', 'Do', 1), wrong('Re4', 'Do', 1), wrong('Re4', 'Do', 1)];
    expect(detect(evs, derive(evs), NOW)).toHaveLength(0);
  });
  it('olvida las confusiones antiguas', () => {
    const evs = [...base, wrong('Re4', 'Do', 25), wrong('Re4', 'Do', 26), wrong('Re4', 'Do', 27)];
    expect(detect(evs, derive(evs), NOW)).toHaveLength(0);
  });
  it('lo hecho en un refuerzo cuenta como trabajado y deja de proponerse', () => {
    const evs = [...base, wrong('Re4', 'Do', 3), wrong('Re4', 'Do', 2), wrong('Do4', 'Re', 2), ev('session', { refuerzo: pairKey('Re4', 'Do4'), n: 9 }, NOW - DAY)];
    expect(currentRefuerzo(evs, derive(evs), null, NOW)).toBeNull();
  });
  it('un refuerzo no adelanta los repasos (no suma sesiones)', () => {
    const st = derive([ev('session', { refuerzo: 'x', n: 5 }, NOW), ev('session', { n: 5 }, NOW + 1)]);
    expect(st.sessions).toBe(1);
    expect(st.refuerzosDone.x).toBe(NOW);
  });
  it('el refuerzo habla de las dos notas y el motivo no lleva cifras', () => {
    const evs = [...base, wrong('Re4', 'Do', 1), wrong('Re4', 'Do', 2), wrong('Re4', 'Do', 3)];
    const r = currentRefuerzo(evs, derive(evs), null, NOW)!;
    expect(r.line).toContain('Re');
    expect(r.line).toContain('Do');
    expect(r.motive).not.toMatch(/\d|%/);
  });
});

describe('sesión de contraste', () => {
  it('empieza comparando y luego alterna las dos notas sin repetir seguida la misma', () => {
    const evs = [...base];
    const q = buildSession(derive(evs), { contrast: { a: 'Re4', b: 'Do4', skills: ['leer'] } }, () => 0.3);
    expect(q[0]).toMatchObject({ kind: 'compara', a: 'Re4', b: 'Do4' });
    const notes = q.slice(1).map((x) => ('note' in x ? x.note : ''));
    expect(new Set(notes)).toEqual(new Set(['Re4', 'Do4']));
    for (let i = 1; i < notes.length; i++) expect(notes[i]).not.toBe(notes[i - 1]);
  });
});

describe('días en hora de España', () => {
  it('las 23:30 de Madrid siguen siendo ese día aunque en UTC ya sea otro', () => {
    expect(dayOf(Date.UTC(2026, 11, 20, 22, 30))).toBe('2026-12-20'); // 23:30 en Madrid
    expect(dayOf(Date.UTC(2026, 11, 20, 23, 30))).toBe('2026-12-21'); // 00:30 en Madrid
  });
});

import { validatePlan } from '../src/ia-validar';
import { buildResumen } from '../web/src/analisis/ia';

describe('lo que diga la IA', () => {
  const keys = [pairKey('Re4', 'Do4')];
  const ok = { elegido: keys[0], motivo: 'Está afianzando Re frente a Do.', resumen: 'Va muy bien con las notas del tejado.', ideas: [{ idea: 'Un juego de Re y Do', porque: 'se le cruzan' }] };
  it('acepta un plan que elige un candidato de la lista', () => expect(validatePlan(ok, keys)).toMatchObject({ elegido: keys[0] }));
  it('rechaza un candidato inventado', () => expect(validatePlan({ ...ok, elegido: 'contraste:La4+Si4' }, keys)).toBeNull());
  it('rechaza cifras o porcentajes en el motivo', () => {
    expect(validatePlan({ ...ok, motivo: 'Falla Re 9 veces' }, keys)).toBeNull();
    expect(validatePlan({ ...ok, resumen: 'Acierta el 80%' }, keys)).toBeNull();
  });
  it('acepta «ninguno» y recorta las ideas', () => {
    const r = validatePlan({ ...ok, elegido: 'ninguno', ideas: Array(6).fill(ok.ideas[0]) }, keys)!;
    expect(r.elegido).toBeNull();
    expect(r.ideas).toHaveLength(3);
  });
});

describe('resumen que se manda a la IA', () => {
  it('no lleva nombre, texto de deberes ni fechas', () => {
    const evs = [...base, wrong('Re4', 'Do', 1), wrong('Re4', 'Do', 2), wrong('Re4', 'Do', 3)];
    const r = buildResumen(evs, derive(evs), { text: 'Laura, repasa Re y Do para el jueves', notes: ['Re4'], piece: 'christus-vincit' }, NOW);
    const txt = JSON.stringify(r);
    expect(txt).not.toContain('Laura');
    expect(txt).not.toContain('jueves');
    expect(txt).not.toContain('christus');
    expect(txt).not.toMatch(/2026|p1/);
    expect(r.candidatos[0].key).toBe(pairKey('Re4', 'Do4'));
    expect(r.deberes).toEqual({ notas: ['Re'], hayPieza: true });
  });
});
