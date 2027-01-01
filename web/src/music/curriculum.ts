// El camino de Laura: mundos y niveles, en el orden en que una niña de 8 años puede sacar las notas.
import { clefNow } from './instrumento';
import { midi, parseNote } from './notes';

export type Skill = 'leer' | 'pistones' | 'colocar';
export const SKILLS: Skill[] = ['leer', 'pistones', 'colocar'];

export interface Level {
  id: string;
  world: number;
  title: string;
  kind: 'notas' | 'pieza' | 'escalera';
  notes: string[]; // notas nuevas de este nivel
  piece?: { id: string; from: number; to: number };
  intro?: string; // lo que cuenta el gato al empezar
  onlyScreen?: boolean; // registro agudo: leer y pistones, sin proponer tocar
}

export interface World {
  n: number;
  name: string;
  place: string;
  levels: Level[];
}

const L = (id: string, world: number, title: string, notes: string[], extra: Partial<Level> = {}): Level => ({ id, world, title, kind: 'notas', notes, ...extra });

export const WORLDS: World[] = [
  {
    n: 1, name: 'El tejado', place: 'tejado',
    levels: [
      L('1-1', 1, 'Sol y Fa', ['Sol4', 'Fa4'], { intro: 'La clave de sol abraza la segunda línea. Ahí vive Sol.' }),
      L('1-2', 1, 'Mi', ['Mi4']),
      L('1-3', 1, 'Re y Do', ['Re4', 'Do4'], { intro: 'Do grave tiene su propia rayita debajo del pentagrama.' }),
    ],
  },
  {
    n: 2, name: 'La chimenea', place: 'chimenea',
    levels: [
      L('2-1', 2, 'Fa sostenido', ['Fa#4'], { intro: 'El sostenido sube la nota un escalón pequeño. Fa sostenido se toca con el segundo pistón.' }),
      L('2-2', 2, 'Christus Vincit · parte A', [], { kind: 'pieza', piece: { id: 'christus-vincit', from: 8, to: 17 }, intro: 'El sostenido del principio manda en toda la línea: todos los Fa son Fa sostenido.' }),
      L('2-3', 2, 'Christus Vincit · parte B', [], { kind: 'pieza', piece: { id: 'christus-vincit', from: 17, to: 25 } }),
    ],
  },
  {
    n: 3, name: 'El callejón', place: 'callejon',
    levels: [
      L('3-1', 3, 'Si grave', ['Si3']),
      L('3-2', 3, 'Si bemol grave', ['Sib3'], { intro: 'El bemol baja la nota un escalón pequeño.' }),
      L('3-3', 3, 'La grave', ['La3']),
      L('3-4', 3, 'La escalera de pistones', [], { kind: 'escalera', intro: 'Cada peldaño baja un escalón pequeño: cero, dos, uno, uno y dos, dos y tres, uno y tres, y los tres.' }),
    ],
  },
  {
    n: 4, name: 'La torre', place: 'torre',
    levels: [
      L('4-1', 4, 'La', ['La4']),
      L('4-2', 4, 'Si bemol y Si', ['Sib4', 'Si4']),
      L('4-3', 4, 'Do agudo', ['Do5'], { intro: 'Do agudo se toca al aire, como Do grave y como Sol. Los pistones eligen el tubo; tu aire elige el piso.' }),
    ],
  },
  {
    n: 5, name: 'La luna', place: 'luna',
    levels: [
      L('5-1', 5, 'Do sostenido y Re bemol', ['Do#4', 'Reb4'], { intro: 'Dos nombres para el mismo sonido, y los mismos pistones.' }),
      L('5-2', 5, 'Re sostenido y Mi bemol', ['Re#4', 'Mib4']),
      L('5-3', 5, 'Sol sostenido y La bemol', ['Sol#4', 'Lab4']),
      L('5-4', 5, 'La sostenido y Sol bemol', ['La#4', 'Solb4']),
      L('5-5', 5, 'Los nombres raros', ['Mi#4', 'Fab4'], { intro: 'En la hoja de Daniel, Mi sostenido suena igual que Fa, y Fa bemol igual que Mi.' }),
      L('5-6', 5, 'La escala cromática', [], { kind: 'pieza', piece: { id: 'cromatica-a', from: 0, to: 13 } }),
    ],
  },
  {
    n: 6, name: 'El sótano', place: 'sotano',
    levels: [
      L('6-1', 6, 'La bemol grave', ['Lab3', 'Sol#3']),
      L('6-2', 6, 'Sol grave', ['Sol3']),
      L('6-3', 6, 'Fa sostenido grave', ['Fa#3', 'Solb3']),
    ],
  },
  {
    n: 7, name: 'Las estrellas', place: 'estrellas',
    levels: [
      L('7-1', 7, 'Do sostenido, Re y Re sostenido agudos', ['Do#5', 'Re5', 'Re#5'], { onlyScreen: true }),
      L('7-2', 7, 'Mi, Fa y Fa sostenido agudos', ['Mi5', 'Fa5', 'Fa#5'], { onlyScreen: true }),
      L('7-3', 7, 'Sol, Sol sostenido y La agudos', ['Sol5', 'Sol#5', 'La5'], { onlyScreen: true }),
      L('7-4', 7, 'La sostenido, Si y Do sobreagudo', ['La#5', 'Si5', 'Do6'], { onlyScreen: true }),
    ],
  },
];

export const LEVELS: Level[] = WORLDS.flatMap((w) => w.levels);
/**
 * El mismo camino leído en clave de fa: cambian los nombres y lo que cuenta el gato. Donde la
 * trompeta enseña dos nombres que en clave de fa serían la misma nota, se deja solo uno.
 */
const IN_BASS: Record<string, { title: string; intro?: string; notes?: string[] }> = {
  '1-1': { title: 'Fa y Mi bemol', intro: 'Los dos puntitos de la clave de fa abrazan la cuarta línea. Ahí vive Fa.' },
  '1-2': { title: 'Re' },
  '1-3': { title: 'Do y Si bemol', intro: 'Seguimos bajando. Si bemol se toca al aire, igual que Fa.' },
  '2-1': { title: 'Mi', intro: 'Mi está un escalón pequeño por encima de Mi bemol. Se toca con el segundo pistón.' },
  '2-2': { title: 'Christus Vincit · parte A', intro: 'El bemol del principio manda en toda la línea: todos los Si son Si bemol.' },
  '3-1': { title: 'La grave' },
  '3-2': { title: 'La bemol grave', intro: 'El bemol baja la nota un escalón pequeño.' },
  '3-3': { title: 'Sol grave' },
  '4-1': { title: 'Sol' },
  '4-2': { title: 'La bemol y La' },
  '4-3': { title: 'Si bemol agudo', intro: 'Si bemol agudo se toca al aire, como Si bemol grave y como Fa. Los pistones eligen el tubo; tu aire elige el piso.' },
  '5-1': { title: 'Si', notes: ['Do#4'], intro: 'Si sin bemol está un escalón pequeño por encima de Si bemol. Lleva los tres pistones.' },
  '5-2': { title: 'Do sostenido y Re bemol', intro: 'Dos nombres para el mismo sonido, y los mismos pistones.' },
  '5-3': { title: 'Fa sostenido y Sol bemol' },
  '5-4': { title: 'Sol sostenido', notes: ['La#4'], intro: 'Sol sostenido suena igual que La bemol.' },
  '5-5': { title: 'Re sostenido', notes: ['Mi#4'], intro: 'Re sostenido suena igual que Mi bemol.' },
  '6-1': { title: 'Sol bemol y Fa sostenido graves' },
  '6-2': { title: 'Fa grave' },
  '6-3': { title: 'Mi grave', notes: ['Fa#3'] },
  '7-1': { title: 'Si, Do y Do sostenido agudos' },
  '7-2': { title: 'Re, Mi bemol y Mi agudos' },
  '7-3': { title: 'Fa, Fa sostenido y Sol agudos' },
  '7-4': { title: 'Sol sostenido, La y Si bemol sobreagudo' },
};
const ORIGINAL = LEVELS.map((l) => ({ ...l }));

/** Pone el mapa en la clave de la cuenta. Hay que llamarla al cambiar de instrumento. */
/** Partituras que esta familia no tiene (son de otra): sus niveles se saltan. Lo rellena pieces.ts. */
export const missingPieces = new Set<string>();

export function tuneLevels(): void {
  LEVELS.forEach((l, i) => Object.assign(l, { intro: undefined }, ORIGINAL[i], clefNow() === 'fa' && IN_BASS[l.id] ? { intro: undefined, ...IN_BASS[l.id] } : clefNow() === 'faSib' && l.id === '1-1' ? { intro: 'Los dos puntitos de la clave de fa abrazan la cuarta línea. Ahí vive Fa.' } : {}));
}

export const levelById = (id: string) => LEVELS.find((l) => l.id === id);

/** Todas las notas que se han presentado hasta un nivel (incluido). */
export function notesUpTo(levelId: string): string[] {
  const out: string[] = [];
  for (const l of LEVELS) {
    out.push(...l.notes);
    if (l.id === levelId) break;
  }
  return out;
}

/** Tocar solo se propone hasta Do agudo: más arriba empuja a apretar la boquilla. */
export const MAX_PLAY_MIDI = 72;
export const playable = (noteId: string) => midi(parseNote(noteId)) <= MAX_PLAY_MIDI;

export const itemKey = (noteId: string, skill: Skill) => `${noteId}|${skill}`;
