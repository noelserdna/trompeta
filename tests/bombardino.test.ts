import { afterEach, describe, expect, it } from 'vitest';
import { setInstrument } from '../web/src/music/instrumento';
import { displayName, fromShown, midi, noteAtStep, note, parseNote, shown, soundingMidi, staffStep, frequency, noteId, type Accidental } from '../web/src/music/notes';
import { valvesFor, valvesLabel } from '../web/src/music/fingerings';
import { parseScore, shownAccidentals, shownKey, keyAccidentals, keyForMeasure } from '../web/src/music/score';
import { LEVELS, tuneLevels } from '../web/src/music/curriculum';
import { onMiddleLine } from '../web/src/music/rhythm';
import { derive, type GameEvent } from '../web/src/state';
import { detectPitch, LOW_RANGE } from '../web/src/audio/pitch';
import { placeWords } from '../web/src/games/words';
import { PIECES } from '../src/pieces';

const use = (i: 'trompeta' | 'bombardino', c: 'sol' | 'fa') => {
  setInstrument(i, c);
  tuneLevels();
};
afterEach(() => use('trompeta', 'sol'));
const name = (id: string) => displayName(parseNote(id));
/** Nombre con octava de lo que se ve en el papel. */
const paper = (id: string) => noteId(shown(parseNote(id)));

describe('bombardino en clave de sol', () => {
  it('se lee y se digita como la trompeta, y suena una octava más grave', () => {
    const before = ['Sol4', 'Do4', 'Fa#3'].map((id) => [name(id), staffStep(parseNote(id)), soundingMidi(parseNote(id))] as const);
    use('bombardino', 'sol');
    ['Sol4', 'Do4', 'Fa#3'].forEach((id, i) => {
      expect(name(id)).toBe(before[i][0]);
      expect(staffStep(parseNote(id))).toBe(before[i][1]);
      expect(soundingMidi(parseNote(id))).toBe(before[i][2] - 12);
    });
  });
});

describe('bombardino en clave de fa', () => {
  // Digitación habitual del bombardino en Si♭ leyendo en clave de fa (notas reales).
  const CHART: [string, string, string][] = [
    ['Fa#3', 'Mi2', '1/2/3'], ['Sol3', 'Fa2', '1/3'], ['La3', 'Sol2', '1/2'], ['Si3', 'La2', '2'], ['Do4', 'Sib2', '0'],
    ['Do#4', 'Si2', '1/2/3'], ['Re4', 'Do3', '1/3'], ['Mi4', 'Re3', '1/2'], ['Fa4', 'Mib3', '1'], ['Fa#4', 'Mi3', '2'],
    ['Sol4', 'Fa3', '0'], ['La4', 'Sol3', '1/2'], ['Sib4', 'Lab3', '1'], ['Si4', 'La3', '2'], ['Do5', 'Sib3', '0'],
    ['Re5', 'Do4', '1'], ['Mi5', 'Re4', '0'], ['Sol5', 'Fa4', '0'], ['Do6', 'Sib4', '0'],
  ];
  it('enseña la nota que suena, con sus pistones', () => {
    use('bombardino', 'fa');
    for (const [id, real, valves] of CHART) {
      expect(paper(id), id).toBe(real);
      expect(valvesLabel(valvesFor(parseNote(id))), id).toBe(valves);
      expect(soundingMidi(parseNote(id)), id).toBe(midi(parseNote(real)));
    }
  });
  it('las coloca en su línea', () => {
    use('bombardino', 'fa');
    expect(staffStep(parseNote('La3'))).toBe(0); // Sol grave, primera línea
    expect(staffStep(parseNote('Do4'))).toBe(2); // Si♭, segunda línea
    expect(staffStep(parseNote('Sol4'))).toBe(6); // Fa, la línea de la clave
    expect(placeWords('Sol4')).toBe('en la cuarta línea');
    expect(staffStep(parseNote('Si4'))).toBe(8); // La, quinta línea
  });
  it('lo que se coloca en el pentagrama vuelve a ser la misma nota', () => {
    use('bombardino', 'fa');
    for (const l of LEVELS) for (const id of l.notes) {
      const n = parseNote(id);
      const back = noteAtStep(staffStep(n), shown(n).acc);
      expect(midi(back), id).toBe(midi(n));
      expect(displayName(back), id).toBe(displayName(n));
    }
  });
  it('una respuesta equivocada se enseña tal como la ha dicho', () => {
    use('bombardino', 'fa');
    for (let letter = 0; letter < 7; letter++) for (const acc of [-1, 0, 1] as Accidental[]) {
      const said = note(letter, 3, acc);
      expect(noteId(shown(fromShown(said)))).toBe(noteId(said));
    }
  });
  it('ninguna partitura ni nivel saca dobles alteraciones ni nombres raros', () => {
    use('bombardino', 'fa');
    const odd = ['Mi#', 'Si#', 'Dob', 'Fab'];
    const all = [...PIECES.flatMap((p) => parseScore(p).measures.flat()).flatMap((e) => (e.note ? [e.note] : [])), ...LEVELS.flatMap((l) => l.notes.map(parseNote))];
    for (const n of all) {
      const s = shown(n);
      expect(Math.abs(s.acc)).toBeLessThanOrEqual(1);
      expect(odd).not.toContain(noteId(s).slice(0, -1));
      expect(soundingMidi(n)).toBe(midi(s));
    }
  });
  it('la armadura baja dos sostenidos y las alteraciones la respetan', () => {
    use('bombardino', 'fa');
    expect([0, 1, 2].map(shownKey)).toEqual([-2, -1, 0]);
    expect(keyAccidentals(-2)).toEqual([0, 0, -1, 0, 0, 0, -1]); // Mi♭ y Si♭
    const cv = parseScore(PIECES.find((p) => p.id === 'christus-vincit')!);
    // La pieza no lleva alteraciones de paso: en la otra clave tampoco debe salir ninguna.
    cv.measures.forEach((m, i) => expect(shownAccidentals(m, keyForMeasure(cv, i)).every((a) => a === null), `compás ${i + 1}`).toBe(true));
  });
  it('cada nivel presenta notas distintas y su título las nombra', () => {
    use('bombardino', 'fa');
    const seen = new Set<string>();
    for (const l of LEVELS.filter((x) => x.kind === 'notas')) for (const id of l.notes) {
      expect(seen.has(paper(id)), `${l.id} ${paper(id)}`).toBe(false);
      seen.add(paper(id));
      const word = displayName(parseNote(id)).replace('♯', ' sostenido').replace('♭', ' bemol');
      expect(l.title, `${l.id}`).toContain(word);
    }
  });
  it('el mapa vuelve al de trompeta al cambiar de cuenta', () => {
    const before = JSON.stringify(LEVELS);
    use('bombardino', 'fa');
    expect(LEVELS[0].title).toBe('Fa y Mi bemol');
    use('trompeta', 'fa'); // la trompeta nunca se lee en clave de fa
    expect(JSON.stringify(LEVELS)).toBe(before);
  });
  it('el ritmo se dibuja en la línea del medio', () => {
    use('bombardino', 'fa');
    expect(staffStep(parseNote(onMiddleLine('Si4:q').split(':')[0]))).toBe(4);
  });
});

describe('cambio de clave', () => {
  it('leer y escribir empieza de nuevo; pistones y monedas se conservan', () => {
    let i = 0;
    const ev = (type: GameEvent['type'], data: Record<string, unknown>): GameEvent => ({ id: `c${i}`, profile: 'p', ts: 1e12 + i++ * 1000, type, data });
    const st = derive([ev('intro', { note: 'Sol4' }), ...['leer', 'pistones', 'colocar'].map((s) => ev('answer', { item: `Sol4|${s}`, ok: true, ms: 900 })), ev('session', {}), ev('clef', { clef: 'sol' })]);
    expect(st.introduced).toEqual([]);
    expect(Object.keys(st.items)).toEqual(['Sol4|pistones']);
    expect(st.earned).toBe(5);
  });
});

describe('micrófono con notas graves', () => {
  it('reconoce de Mi2 a Si♭4 con el timbre rico del metal', () => {
    for (const rate of [44100, 48000]) for (let m = 40; m <= 70; m++) {
      const f = frequency(m);
      const buf = Float32Array.from({ length: 4096 }, (_, i) => [0.5, 1, 0.8, 0.5, 0.3].reduce((s, a, k) => s + 0.1 * a * Math.sin((2 * Math.PI * f * (k + 1) * i) / rate + k), 0));
      const r = detectPitch(buf, rate, 0.008, LOW_RANGE);
      expect(Math.abs(1200 * Math.log2(r!.freq / f)), `midi ${m} a ${rate}`).toBeLessThan(15);
    }
  });
});

describe('clave de fa en Si♭', () => {
  afterEach(() => setInstrument());
  it('nombra como la trompeta y dibuja en clave de fa una octava más abajo', () => {
    setInstrument('bombardino', 'faSib');
    // Sin pistones: Do4 guardado, suena Si♭2, se ve Do3 (segundo espacio de la clave de fa).
    const c = parseNote('Do4');
    expect(displayName(c)).toBe('Do');
    expect(soundingMidi(c)).toBe(46);
    expect(midi(shown(c))).toBe(48);
    expect(staffStep(c)).toBe(3);
    // Fa4 guardado: cuarta línea, donde abrazan los puntitos.
    expect(staffStep(parseNote('Fa4'))).toBe(6);
    expect(noteId(fromShown(shown(parseNote('Fa#4'))))).toBe(noteId(parseNote('Fa#4')));
    expect(valvesLabel(valvesFor(parseNote('Mi4')))).toBe(valvesLabel(valvesFor(parseNote('Mi4'))));
    expect(shownKey(1)).toBe(1);
  });
});
