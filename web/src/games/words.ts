// Cómo habla el gato de cada nota: nombre, sitio en el pentagrama y pistones.
import { displayName, midi, parseNote, registerWord, spokenName, staffStep, LETTER_NAMES, type Note } from '../music/notes';
import { valvesFor, valvesLabel, valvesSpoken } from '../music/fingerings';

export const noteOf = (id: string): Note => parseNote(id);
export const nameOf = (id: string) => displayName(parseNote(id));

/** "Do grave", "Do agudo", "Sol": con registro solo cuando hace falta distinguir. */
export function fullName(id: string, known: string[] = []): string {
  const n = parseNote(id);
  const twin = known.some((k) => k !== id && parseNote(k).letter === n.letter && parseNote(k).acc === n.acc);
  const reg = registerWord(n);
  return displayName(n) + (twin && reg ? ` ${reg}` : '');
}

export function spokenFull(id: string, known: string[] = []): string {
  const n = parseNote(id);
  const twin = known.some((k) => k !== id && parseNote(k).letter === n.letter && parseNote(k).acc === n.acc);
  const reg = registerWord(n);
  return spokenName(n) + (twin && reg ? ` ${reg}` : '');
}

/** Dónde vive la nota, dicho para una niña. */
export function placeWords(id: string): string {
  const step = staffStep(parseNote(id));
  const ord = ['primera', 'segunda', 'tercera', 'cuarta', 'quinta'];
  const ordM = ['primer', 'segundo', 'tercer', 'cuarto'];
  if (step >= 0 && step <= 8) return step % 2 === 0 ? `en la ${ord[step / 2]} línea` : `en el ${ordM[(step - 1) / 2]} espacio`;
  if (step === -1) return 'colgada debajo de la primera línea';
  if (step === -2) return 'en su propia rayita, debajo del pentagrama';
  if (step === 9) return 'sentada encima de la quinta línea';
  if (step < -2) return 'muy abajo, con rayitas propias';
  return 'muy arriba, con rayitas propias';
}

export const valvesText = (id: string) => valvesSpoken(valvesFor(parseNote(id)));
export const valvesTag = (id: string) => valvesLabel(valvesFor(parseNote(id)));

/** Como la rotula Daniel en su hoja de posiciones: sin alteración y con barras ("DO 1/2/3"). */
export function teacherLabel(id: string): string {
  const n = parseNote(id);
  return `${LETTER_NAMES[n.letter].toUpperCase()} ${valvesTag(id)}`;
}

export const midiOf = (id: string) => midi(parseNote(id));
