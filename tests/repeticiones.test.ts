import { describe, expect, it } from 'vitest';
import { badMeasures, excerpt, parseScore, playOrder, timeline, type ScoreSource } from '../web/src/music/score';
import { Reattack } from '../web/src/audio/pitch';

const bars = (n: number) => Array.from({ length: n }, () => 'Re4:w').join(' | ');
const src = (n: number, extra: Partial<ScoreSource> = {}): ScoreSource => ({ id: 'x', title: 'x', subtitle: '', group: 'pieza', key: 0, time: [4, 4], tempo: 60, score: bars(n), ...extra });
const printed = (order: number[]) => order.map((i) => i + 1); // como en el papel, desde 1

describe('orden de tocar', () => {
  it('sin repeticiones, de principio a fin', () => {
    expect(playOrder(parseScore(src(4)))).toEqual([0, 1, 2, 3]);
  });

  it('Cinco Llagas: dos repeticiones con casillas', () => {
    const s = parseScore(src(35, { repeats: [{ from: 0, to: 8, first: 6 }, { from: 10, to: 18, first: 17 }] }));
    const want = [...range(1, 8), ...range(1, 6), 9, 10, ...range(11, 18), ...range(11, 17), ...range(19, 35)];
    expect(printed(playOrder(s))).toEqual(want);
  });

  it('La Salve: repeticiones y D.S. al Fine en la 1.ª casilla', () => {
    const s = parseScore(src(41, { repeats: [{ from: 0, to: 8, first: 7 }, { from: 9, to: 17, first: 16 }], jump: { segno: 0, ds: 40, fine: 7 } }));
    const want = [...range(1, 8), ...range(1, 7), 9, ...range(10, 17), ...range(10, 16), ...range(18, 41), ...range(1, 8)];
    expect(printed(playOrder(s))).toEqual(want);
  });

  it('repetición sin casillas', () => {
    expect(printed(playOrder(parseScore(src(4, { repeats: [{ from: 1, to: 3 }] }))))).toEqual([1, 2, 3, 2, 3, 4]);
  });

  it('la línea de tiempo repite las figuras impresas y sigue sumando tiempo', () => {
    const t = timeline(parseScore(src(3, { repeats: [{ from: 0, to: 2 }] })));
    expect(t.map((e) => e.index)).toEqual([0, 1, 0, 1, 2]);
    expect(t.map((e) => e.start)).toEqual([0, 4, 8, 12, 16]);
    expect(t.map((e) => e.pos)).toEqual([0, 1, 2, 3, 4]);
    expect(timeline(parseScore(src(3, { repeats: [{ from: 0, to: 2 }] })), 3).map((e) => e.index)).toEqual([1, 2]);
  });

  it('un trozo conserva las repeticiones que caben enteras', () => {
    const s = parseScore(src(20, { repeats: [{ from: 0, to: 8, first: 6 }, { from: 10, to: 18, first: 17 }], jump: { segno: 0, ds: 19, fine: 7 } }));
    const a = excerpt(s, 10, 19);
    expect(a.repeats).toEqual([{ from: 0, to: 8, first: 7 }]);
    expect(a.jump).toBeUndefined();
    expect(printed(playOrder(a))).toEqual([...range(1, 8), ...range(1, 7), 9]);
    expect(excerpt(s, 2, 12).repeats).toEqual([]);
  });
});

describe('ligaduras', () => {
  it('suman duración, cuadran en el compás y la continuación no se vuelve a atacar', () => {
    const s = parseScore(src(1, { score: 'Mi4:h~ Mi4:q r:e. Mi4:s' }));
    expect(badMeasures(s)).toEqual([]);
    const t = timeline(s);
    expect(t[0].ev.tie).toBe(true);
    expect(t.map((e) => e.tiedOn)).toEqual([false, true, false, false]);
  });

  it('la ligadura con respiración se lee en cualquier orden', () => {
    const s = parseScore(src(1, { score: "Re4:h~' Re4:h" }));
    expect(s.measures[0][0].tie && s.measures[0][0].breath).toBe(true);
  });
});

describe('golpe de lengua', () => {
  const run = (levels: number[]) => {
    const r = new Reattack();
    return levels.map((l, i) => r.push(l, i * 16)).filter(Boolean).length;
  };
  it('una nota sostenida no se cuenta dos veces', () => {
    expect(run([...Array(60).fill(0.1), ...Array(60).fill(0.085)])).toBe(0);
  });
  it('dos notas picadas con una caída breve se cuentan', () => {
    expect(run([...Array(40).fill(0.1), 0.03, 0.02, 0.03, ...Array(40).fill(0.1)])).toBe(1);
  });
  it('tres notas picadas dan dos re-ataques', () => {
    const note = Array(30).fill(0.12);
    expect(run([...note, 0.02, 0.02, ...note, 0.03, ...note])).toBe(2);
  });
});

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}
