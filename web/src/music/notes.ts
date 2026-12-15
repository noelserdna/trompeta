// Notas ESCRITAS para trompeta en Si♭. Do4 escrito = MIDI 60 y suena un tono por debajo (Si♭3).
// Con bombardino en clave de fa, lo que se ve y se nombra es la nota traducida (ver `shown`).
import { bassStaff, clefNow, transposition } from './instrumento';

export type Accidental = -2 | -1 | 0 | 1 | 2; // los dobles solo salen al traducir una respuesta equivocada

export interface Note {
  letter: number; // 0 = Do … 6 = Si
  acc: Accidental;
  octave: number; // Do4 = Do central escrito
  exact?: boolean; // viene de lo que ha puesto en pantalla: se enseña tal cual, sin reescribir
}

export const LETTER_NAMES = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'] as const;
const LETTER_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

export const LOWEST = 54; // Fa♯3 escrito
export const HIGHEST = 84; // Do6 escrito

export function note(letter: number, octave: number, acc: Accidental = 0): Note {
  return { letter, acc, octave };
}

/** Clave estable: "Do4", "Fa#4", "Sib3". */
export function noteId(n: Note): string {
  return LETTER_NAMES[n.letter] + (n.acc === 1 ? '#' : n.acc === -1 ? 'b' : '') + n.octave;
}

export function parseNote(id: string): Note {
  const m = /^(Do|Re|Mi|Fa|Sol|La|Si)(#|b)?(\d)$/.exec(id);
  if (!m) throw new Error(`Nota no válida: ${id}`);
  return {
    letter: LETTER_NAMES.indexOf(m[1] as (typeof LETTER_NAMES)[number]),
    acc: m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0,
    octave: Number(m[3]),
  };
}

/** MIDI de la nota escrita. */
export function midi(n: Note): number {
  return 12 * (n.octave + 1) + LETTER_SEMITONES[n.letter] + n.acc;
}

/** MIDI del sonido real (lo que oye el micrófono o suena en el altavoz). */
export function soundingMidi(n: Note | number): number {
  return (typeof n === 'number' ? n : midi(n)) - transposition();
}

const NINTH = 14; // en clave de fa se escribe la nota real: una novena mayor más abajo

/** Mueve una nota una novena mayor (dir = −1 baja, 1 sube) conservando cómo se escribe. */
function ninth(n: Note, dir: -1 | 1): Note {
  const steps = n.octave * 7 + n.letter + dir * 8;
  const moved: Note = { letter: ((steps % 7) + 7) % 7, octave: Math.floor(steps / 7), acc: 0 };
  return { ...moved, acc: (midi(n) + dir * NINTH - midi(moved)) as Accidental };
}

/**
 * La nota que se ve en el papel. En clave de sol es la misma; en clave de fa, la que suena: Sol → Fa,
 * Do → Si♭. Las rarezas que salen al bajar (Do♭, Fa♭, dobles bemoles) se escriben de forma normal.
 */
export function shown(n: Note): Note {
  if (clefNow() === 'sol') return n;
  if (clefNow() === 'faSib') return { ...n, octave: n.octave - 1 };
  const out = ninth(n, -1);
  const odd = Math.abs(out.acc) > 1 || (out.acc === -1 && (out.letter === 0 || out.letter === 3)) || (out.acc === 1 && (out.letter === 2 || out.letter === 6));
  return odd && !n.exact ? fromMidi(midi(out)) : out;
}

/** Al revés: de la nota que ha elegido en pantalla a la nota guardada. */
export function fromShown(n: Note): Note {
  if (clefNow() === 'sol') return n;
  if (clefNow() === 'faSib') return { ...n, octave: n.octave + 1 };
  return { ...ninth(n, 1), exact: true };
}

/** Primera línea del pentagrama, contada en pasos: Mi4 en clave de sol, Sol2 en clave de fa. */
const bottomLine = () => (bassStaff() ? 2 * 7 + 4 : 4 * 7 + 2);

/** Posición en el pentagrama en pasos diatónicos: 0 = primera línea, 8 = quinta línea. */
export function staffStep(n: Note): number {
  const s = shown(n);
  return s.octave * 7 + s.letter - bottomLine();
}

/** La nota de una posición del pentagrama (la inversa de `staffStep`). */
export function noteAtStep(step: number, acc: Accidental = 0): Note {
  const d = step + bottomLine();
  return fromShown({ letter: ((d % 7) + 7) % 7, octave: Math.floor(d / 7), acc });
}

/** Líneas adicionales que necesita una posición (en pasos pares fuera del pentagrama). */
export function ledgerSteps(step: number): number[] {
  const out: number[] = [];
  for (let s = -2; s >= step; s -= 2) out.push(s);
  for (let s = 10; s <= step; s += 2) out.push(s);
  return out;
}

/** Nombre para mostrar: "Do", "Fa♯", "Si♭". */
export function displayName(n: Note): string {
  const s = shown(n);
  return LETTER_NAMES[s.letter] + (s.acc === 1 ? '♯' : s.acc === -1 ? '♭' : '');
}

/** Nombre para decir en voz alta: "Fa sostenido", "Si bemol". */
export function spokenName(n: Note): string {
  const s = shown(n);
  return LETTER_NAMES[s.letter] + (s.acc === 1 ? ' sostenido' : s.acc === -1 ? ' bemol' : '');
}

/** Registro en palabras, para distinguir Do grave de Do agudo sin números de octava. */
export function registerWord(n: Note): string {
  const m = midi(n);
  if (m <= 60) return 'grave'; // Do4 es el «Do grave» de la trompeta
  if (m >= 84) return 'sobreagudo';
  if (m >= 72) return 'agudo';
  return '';
}

const SHARP_SPELL: [number, Accidental][] = [
  [0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0],
];
const FLAT_SPELL: [number, Accidental][] = [
  [0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0],
];

/** Nota escrita a partir de un MIDI escrito, con sostenidos (subiendo) o bemoles (bajando). */
export function fromMidi(m: number, prefer: 'sharp' | 'flat' = 'sharp'): Note {
  const pc = ((m % 12) + 12) % 12;
  const [letter, acc] = (prefer === 'sharp' ? SHARP_SPELL : FLAT_SPELL)[pc];
  return { letter, acc, octave: Math.floor(m / 12) - 1 };
}

/** La otra forma de escribir el mismo sonido (Do♯ ↔ Re♭), o null si es natural. */
export function enharmonic(n: Note): Note | null {
  if (n.acc === 0) return null;
  return fromMidi(midi(n), n.acc === 1 ? 'flat' : 'sharp');
}

export function sameSound(a: Note, b: Note): boolean {
  return midi(a) === midi(b);
}

export function frequency(midiNumber: number, a4 = 440): number {
  return a4 * Math.pow(2, (midiNumber - 69) / 12);
}

/** MIDI fraccionario a partir de una frecuencia. */
export function midiFromFrequency(freq: number, a4 = 440): number {
  return 69 + 12 * Math.log2(freq / a4);
}
