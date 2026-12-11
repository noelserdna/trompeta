import { midi, type Note, LOWEST, HIGHEST } from './notes';

/** Pistones pulsados, p. ej. [1, 3]. Vacío = al aire (posición 0). */
export type Valves = number[];

// Digitación de Fa♯3 a Do6 escritos, comprobada nota a nota contra la hoja
// «Escala de la trompeta (posiciones)» de Daniel.
const TABLE = [
  '123', '13', '23', '12', '1', '2', // Fa♯3 … Si3
  '0', '123', '13', '23', '12', '1', '2', '0', '23', '12', '1', '2', // Do4 … Si4
  '0', '12', '1', '2', '0', '1', '2', '0', '23', '12', '1', '2', // Do5 … Si5
  '0', // Do6
];

export function valvesForMidi(m: number): Valves {
  if (m < LOWEST || m > HIGHEST) throw new Error(`Fuera del registro: ${m}`);
  const code = TABLE[m - LOWEST];
  return code === '0' ? [] : [...code].map(Number);
}

export function valvesFor(n: Note): Valves {
  return valvesForMidi(midi(n));
}

export function sameValves(a: Valves, b: Valves): boolean {
  return [...a].sort().join('') === [...b].sort().join('');
}

/** Como lo escribe el profesor en su hoja: "0", "1/2", "1/2/3". */
export function valvesLabel(v: Valves): string {
  return v.length ? [...v].sort().join('/') : '0';
}

/** Para decirlo en voz alta: "al aire", "primero y tercero". */
export function valvesSpoken(v: Valves): string {
  if (!v.length) return 'al aire, sin pistones';
  const names = ['', 'primero', 'segundo', 'tercero'];
  const parts = [...v].sort().map((x) => names[x]);
  return parts.length === 1 ? `el ${parts[0]}` : parts.slice(0, -1).join(', ') + ' y ' + parts[parts.length - 1];
}

/** La escalera de pistones de «Técnica básica»: cada peldaño baja un semitono. */
export const VALVE_LADDER: Valves[] = [[], [2], [1], [1, 2], [2, 3], [1, 3], [1, 2, 3]];

/** Otras notas escritas que salen con la misma posición (los «pisos» del edificio). */
export function sameValveNotes(m: number): number[] {
  const v = valvesForMidi(m);
  const out: number[] = [];
  for (let x = LOWEST; x <= HIGHEST; x++) if (x !== m && sameValves(valvesForMidi(x), v)) out.push(x);
  return out;
}

/** Semitonos que baja una combinación: el 2.º baja uno, el 1.º dos y el 3.º tres. */
export const valveDrop = (v: Valves): number => v.reduce((sum, x) => sum + [0, 2, 1, 3][x], 0);

/**
 * Nota escrita que sonaría con esos pistones, la más cercana a la que se buscaba. Sirve para
 * cualquier combinación, también las alternativas que no están en la tabla (3 solo = 1 y 2).
 */
export function soundingWith(v: Valves, target: number): number {
  const drop = valveDrop(v);
  let best = target;
  let dist = 99;
  for (let m = LOWEST; m <= HIGHEST; m++) {
    if (valveDrop(valvesForMidi(m)) === drop && Math.abs(m - target) < dist) {
      best = m;
      dist = Math.abs(m - target);
    }
  }
  return best;
}
