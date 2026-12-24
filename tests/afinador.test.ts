import { describe, expect, it } from 'vitest';
import { advice, classify, pos, Smoother, zone } from '../web/src/music/afinacion';
import { levelToUnit, LevelMeter } from '../web/src/audio/nivel';

describe('posición en la columna', () => {
  it('centro, simetría, crece y llega al extremo a los 7 semitonos', () => {
    expect(pos(0)).toBe(0);
    expect(pos(-2)).toBeCloseTo(-pos(2));
    for (let d = 0; d < 7; d += 0.25) expect(pos(d + 0.25)).toBeGreaterThan(pos(d));
    expect(pos(0.5)).toBeCloseTo(0.33, 1);
    expect(pos(7)).toBeCloseTo(1);
    expect(pos(12)).toBe(1);
  });
  it('el centro está ampliado: medio semitono ocupa un tercio de la mitad', () => {
    expect(pos(0.5) / pos(7)).toBeGreaterThan(0.3);
    expect(pos(5) - pos(4)).toBeLessThan(pos(0.5));
  });
});

describe('zonas con histéresis', () => {
  it('entra en verde a 0,25 y no sale hasta 0,32', () => {
    expect(zone(0.28)).toBe('ambar');
    expect(zone(0.2)).toBe('verde');
    expect(zone(0.31, 'verde')).toBe('verde');
    expect(zone(-0.33, 'verde')).toBe('ambar');
    expect(zone(0.6)).toBe('lejos');
  });
});

describe('consejo', () => {
  it('distingue afinación, aire y pistones', () => {
    expect(classify(60, 60)).toBe('bien');
    expect(classify(60, 60, 40)).toBe('alta');
    expect(classify(60, 60, -40)).toBe('baja');
    expect(classify(67, 60)).toBe('aire-'); // Sol4 con los pistones de Do4: sale aguda, menos aire
    expect(classify(60, 67)).toBe('aire+');
    expect(classify(64, 62)).toBe('pistones');
    expect(advice('aire+', 60, 67)).toContain('aire más rápido');
    expect(advice('pistones', 64, 62)).toContain('más grave');
  });
});

describe('suavizado', () => {
  it('quita un salto de octava suelto', () => {
    const s = new Smoother();
    let v = 0;
    [0.1, 0.1, 12, 0.1, 0.1].forEach((x, i) => (v = s.push(x, i * 16)));
    expect(Math.abs(v)).toBeLessThan(0.5);
  });
  it('se coloca de golpe si el salto es de verdad', () => {
    const s = new Smoother();
    let v = 0;
    [0, 0, 0, 5, 5, 5, 5, 5].forEach((x, i) => (v = s.push(x, i * 16)));
    expect(v).toBeCloseTo(5, 0);
  });
});

describe('nivel del micrófono', () => {
  it('el ruido de la habitación da casi 0 y la trompeta llena', () => {
    expect(levelToUnit(0.003, -55)).toBeLessThan(0.1);
    const t = levelToUnit(0.1, -55);
    expect(t).toBeGreaterThan(0.6);
    expect(t).toBeLessThanOrEqual(1);
  });
  it('el suelo de ruido se adapta solo', () => {
    const m = new LevelMeter();
    for (let i = 0; i < 300; i++) m.push(0.02, i * 16); // habitación más ruidosa
    expect(m.floorDb).toBeLessThan(-30);
    expect(m.floorDb).toBeGreaterThan(-60);
    let last = { unit: 0, loud: false };
    for (let i = 300; i < 360; i++) last = m.push(0.3, i * 16);
    expect(last.loud).toBe(true);
    expect(last.unit).toBeGreaterThan(0.4);
  });
  it('tocar mucho rato no sube el suelo de ruido', () => {
    const m = new LevelMeter();
    for (let i = 0; i < 60; i++) m.push(0.002, i * 16);
    let last = { unit: 0, loud: false };
    for (let i = 60; i < 60 * 60 * 2; i++) last = m.push(0.15, i * 16); // casi dos minutos tocando
    expect(m.floorDb).toBeLessThan(-50);
    expect(last.unit).toBeGreaterThan(0.8);
  });
});
