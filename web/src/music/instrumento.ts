// Qué instrumento toca la cuenta que ha entrado y en qué clave lee.
import { family, HOME_FAMILY } from '../familia-info';
//
// Las notas se guardan siempre «como para trompeta en Si♭» (Sol4 = sin pistones), porque el
// bombardino lleva los mismos pistones para la misma nota escrita en clave de sol. Así el mapa, el
// progreso y las digitaciones son comunes; solo cambia lo que se ve en el papel (clave de fa) y la
// altura a la que suena (una octava más grave que la trompeta).
export type Instrument = 'trompeta' | 'bombardino';
/**
 * sol: clave de sol en Si♭ (como la trompeta). fa: clave de fa en Do, se escribe la nota que suena.
 * faSib: clave de fa en Si♭, transpositora: se escribe y se nombra como la trompeta, una octava más
 * abajo en el papel (Do sin pistones suena Si♭), como en muchas bandas.
 */
export type Clef = 'sol' | 'fa' | 'faSib';

let instrument: Instrument = 'trompeta';
let clef: Clef = 'sol';

export function setInstrument(i: Instrument = 'trompeta', c: Clef = 'sol'): void {
  instrument = i === 'bombardino' ? 'bombardino' : 'trompeta';
  clef = instrument === 'bombardino' && (c === 'fa' || c === 'faSib') ? c : 'sol'; // la trompeta no se lee en clave de fa
}
export const instrumentNow = (): Instrument => instrument;
export const clefNow = (): Clef => clef;
/** Pentagrama con clave de fa (en Do o en Si♭). */
export const bassStaff = (): boolean => clef !== 'sol';
/** Se escribe la nota que suena (clave de fa en Do): cambian los nombres respecto a la trompeta. */
export const concertNames = (): boolean => clef === 'fa';
/** Cómo se dice la clave a un mayor. */
export const clefLabel = (c: Clef = clef): string => (c === 'fa' ? 'clave de fa' : c === 'faSib' ? 'clave de fa en Si♭' : 'clave de sol');
export const isEuph = (): boolean => instrument === 'bombardino';

/** Semitonos entre la nota guardada y la que suena. */
export const transposition = (): number => (isEuph() ? 14 : 2);

/** «la trompeta» / «el bombardino». */
export const theHorn = (): string => (isEuph() ? 'el bombardino' : 'la trompeta');
/**
 * Quién le da clase. En la familia original, Daniel es el profesor de trompeta (el de bombardino es
 * otra persona); en las demás, el que haya puesto el tutor.
 */
export const teacher = (): string => {
  const f = family();
  if (!f || f.id === HOME_FAMILY) return isEuph() ? 'su profesor' : 'Daniel';
  return f.profesor || 'su profesor';
};
/** «de Daniel» o «del profesor». */
export const ofTeacher = (): string => (teacher().startsWith('su ') ? 'del profesor' : `de ${teacher()}`);
/** Elige el texto según el instrumento, cuando cambia algo más que el nombre. */
export const byHorn = <T>(trumpet: T, euph: T): T => (isEuph() ? euph : trumpet);
