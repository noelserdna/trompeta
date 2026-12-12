// Qué instrumento toca la cuenta que ha entrado y en qué clave lee.
//
// Las notas se guardan siempre «como para trompeta en Si♭» (Sol4 = sin pistones), porque el
// bombardino lleva los mismos pistones para la misma nota escrita en clave de sol. Así el mapa, el
// progreso y las digitaciones son comunes; solo cambia lo que se ve en el papel (clave de fa) y la
// altura a la que suena (una octava más grave que la trompeta).
export type Instrument = 'trompeta' | 'bombardino';
export type Clef = 'sol' | 'fa';

let instrument: Instrument = 'trompeta';
let clef: Clef = 'sol';

export function setInstrument(i: Instrument = 'trompeta', c: Clef = 'sol'): void {
  instrument = i === 'bombardino' ? 'bombardino' : 'trompeta';
  clef = instrument === 'bombardino' && c === 'fa' ? 'fa' : 'sol'; // la trompeta no se lee en clave de fa
}
export const instrumentNow = (): Instrument => instrument;
export const clefNow = (): Clef => clef;
export const isEuph = (): boolean => instrument === 'bombardino';

/** Semitonos entre la nota guardada y la que suena. */
export const transposition = (): number => (isEuph() ? 14 : 2);

/** «la trompeta» / «el bombardino». */
export const theHorn = (): string => (isEuph() ? 'el bombardino' : 'la trompeta');
/** Daniel es el profesor de trompeta; el de bombardino puede ser otra persona. */
export const teacher = (): string => (isEuph() ? 'su profesor' : 'Daniel');
/** Elige el texto según el instrumento, cuando cambia algo más que el nombre. */
export const byHorn = <T>(trumpet: T, euph: T): T => (isEuph() ? euph : trumpet);
