import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fromMidi, midi, note, parseNote, noteId, staffStep, ledgerSteps, enharmonic, frequency, displayName } from '../web/src/music/notes';
import { valvesFor, valvesLabel, sameValveNotes, valvesForMidi, VALVE_LADDER } from '../web/src/music/fingerings';
import { detectPitch, NoteTracker } from '../web/src/audio/pitch';

describe('notas', () => {
  it('convierte entre nombre y MIDI escrito', () => {
    expect(midi(parseNote('Do4'))).toBe(60);
    expect(midi(parseNote('Fa#3'))).toBe(54);
    expect(midi(parseNote('Do6'))).toBe(84);
    expect(noteId(fromMidi(61))).toBe('Do#4');
    expect(noteId(fromMidi(61, 'flat'))).toBe('Reb4');
    expect(displayName(parseNote('Sib3'))).toBe('Si♭');
  });
  it('coloca las notas en el pentagrama', () => {
    expect(staffStep(parseNote('Mi4'))).toBe(0);
    expect(staffStep(parseNote('Sol4'))).toBe(2);
    expect(staffStep(parseNote('Fa5'))).toBe(8);
    expect(staffStep(parseNote('Do4'))).toBe(-2);
    expect(ledgerSteps(-2)).toEqual([-2]);
    expect(ledgerSteps(staffStep(parseNote('Fa#3')))).toEqual([-2, -4, -6]);
    expect(ledgerSteps(staffStep(parseNote('Do6')))).toEqual([10, 12]);
    expect(ledgerSteps(4)).toEqual([]);
  });
  it('conoce las enarmonías', () => {
    expect(noteId(enharmonic(parseNote('Do#4'))!)).toBe('Reb4');
    expect(enharmonic(note(0, 4))).toBeNull();
  });
});

describe('pistones (hoja de posiciones del profesor)', () => {
  // Transcrito de la hoja: escala ascendente con sostenidos.
  const SUBIENDO: [string, string][] = [
    ['Fa#3', '1/2/3'], ['Sol3', '1/3'], ['Sol#3', '2/3'], ['La3', '1/2'], ['La#3', '1'], ['Si3', '2'],
    ['Do4', '0'], ['Do#4', '1/2/3'], ['Re4', '1/3'], ['Re#4', '2/3'], ['Mi4', '1/2'], ['Fa4', '1'],
    ['Fa#4', '2'], ['Sol4', '0'], ['Sol#4', '2/3'], ['La4', '1/2'], ['La#4', '1'], ['Si4', '2'],
    ['Do5', '0'], ['Do#5', '1/2'], ['Re5', '1'], ['Re#5', '2'], ['Mi5', '0'], ['Fa5', '1'],
    ['Fa#5', '2'], ['Sol5', '0'], ['Sol#5', '2/3'], ['La5', '1/2'], ['La#5', '1'], ['Si5', '2'], ['Do6', '0'],
  ];
  // Escala descendente con bemoles (la hoja escribe Do♭ donde suena Si).
  const BAJANDO: [string, string][] = [
    ['Sib5', '1'], ['Lab5', '2/3'], ['Solb5', '2'], ['Mib5', '2'], ['Reb5', '1/2'],
    ['Sib4', '1'], ['Lab4', '2/3'], ['Solb4', '2'], ['Mib4', '2/3'], ['Reb4', '1/2/3'],
    ['Sib3', '1'], ['Lab3', '2/3'], ['Solb3', '1/2/3'],
  ];
  it.each([...SUBIENDO, ...BAJANDO])('%s → %s', (id, label) => {
    expect(valvesLabel(valvesFor(parseNote(id)))).toBe(label);
  });
  it('cubre las 31 notas', () => expect(SUBIENDO).toHaveLength(31));
  it('la escalera baja un semitono por peldaño desde Sol4', () => {
    VALVE_LADDER.forEach((v, i) => expect(valvesForMidi(67 - i)).toEqual(v));
  });
  it('sabe qué notas comparten posición', () => {
    expect(sameValveNotes(60)).toEqual([67, 72, 76, 79, 84]);
  });
});

function synth(freq: number, sr: number, n: number, harmonics: number[]): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    harmonics.forEach((a, h) => (v += a * Math.sin((2 * Math.PI * freq * (h + 1) * i) / sr + h)));
    out[i] = v * 0.2;
  }
  return out;
}

describe('detector de tono', () => {
  // Timbre tipo metal: armónicos 2.º y 3.º más fuertes que la fundamental.
  const BRASS = [0.6, 1, 0.9, 0.7, 0.5, 0.35, 0.2, 0.1];
  for (const sr of [44100, 48000]) {
    it(`reconoce todo el registro real Mi3–Si♭5 a ${sr} Hz`, () => {
      for (let m = 52; m <= 82; m++) {
        const r = detectPitch(synth(frequency(m), sr, 2048, BRASS), sr);
        expect(r, `midi ${m}`).not.toBeNull();
        expect(Math.abs(1200 * Math.log2(r!.freq / frequency(m))), `midi ${m}`).toBeLessThan(10);
      }
    });
  }
  it('calla con silencio y con ruido', () => {
    expect(detectPitch(new Float32Array(2048), 48000)).toBeNull();
    const noise = Float32Array.from({ length: 2048 }, (_, i) => Math.sin(i * 12.9898) * 43758.5453 % 1 * 0.3);
    const r = detectPitch(noise, 48000);
    expect(r === null || r.clarity < 0.8).toBe(true);
  });
  it('reconoce una trompeta de verdad (muestras VSCO 2 CE)', () => {
    for (const m of [53, 57, 60, 63, 67, 70, 74, 77, 81, 84]) {
      const bytes = readFileSync(new URL(`./fixtures/t${m}.raw`, import.meta.url));
      const all = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 2);
      const r = detectPitch(all.slice(4096, 4096 + 2048), 44100);
      expect(r, `midi ${m}`).not.toBeNull();
      const cents = 1200 * Math.log2(r!.freq / frequency(m));
      expect(Math.abs(cents), `midi ${m}: ${r!.freq.toFixed(1)} Hz`).toBeLessThan(50);
    }
  });
  it('el seguidor pide nota mantenida', () => {
    const t = new NoteTracker(280);
    const r = { freq: frequency(58), clarity: 0.95, rms: 0.1 };
    expect(t.push(r, 0)).toBeNull();
    expect(t.push(r, 150)).toBeNull();
    expect(t.push(r, 300)?.midi).toBe(58);
    expect(t.push(null, 320)).toBeNull();
    expect(t.push(r, 340)).toBeNull();
  });
});

import { soundingWith } from '../web/src/music/fingerings';
describe('qué suena con cada combinación', () => {
  it('3 solo suena como 1 y 2, y lo no escrito cae en la nota más cercana', () => {
    expect(soundingWith([3], 67)).toBe(69); // buscando Sol con el 3: el piso más cercano es La
    expect(soundingWith([1, 2], 67)).toBe(69);
    expect(soundingWith([], 65)).toBe(67); // buscando Fa al aire: suena Sol
    expect(soundingWith([1], 67)).toBe(65);
  });
});
