// Partituras que sirve el servidor (solo con el código de familia).
//
// Este fichero es el EJEMPLO público. Las partituras reales del profesor van en `src/pieces.ts`,
// que no se sube al repositorio: `npm install` lo crea copiando este ejemplo si no existe.
//
// Notación: compases separados por "|"; cada figura es nota:duración.
//   duraciones: w redonda, h blanca, q negra, e corchea, s semicorchea, te corchea de tresillo;
//   "." puntillo, ".." doble puntillo; "r" es silencio; "'" al final = respiración después.
//
// El mapa de niveles espera dos identificadores: `cromatica-a` (escala cromática de Do a Do) y
// `christus-vincit` (pieza con secciones). Si falta una pieza, su nivel no se abre.

export interface PieceSource {
  id: string;
  title: string;
  subtitle: string;
  group: 'escala' | 'pieza';
  key: number; // sostenidos de la armadura
  time: [number, number];
  tempo: number;
  score: string;
  sections?: { name: string; from: number; to: number; key?: number }[]; // compases, desde 0
}

const UP = 'Do4 Do#4 Re4 Re#4 Mi4 Fa4 Fa#4 Sol4 Sol#4 La4 La#4 Si4'.split(' ');
const DOWN = 'Do5 Si4 Sib4 La4 Lab4 Sol4 Solb4 Fa4 Mi4 Mib4 Re4 Reb4 Do4'.split(' ');
const seq = (notes: string[], d: string) => notes.map((n) => `${n}:${d}`);
const bars = (tokens: string[], perBar: number) => {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i += perBar) out.push(tokens.slice(i, i + perBar).join(' '));
  return out.join(' | ');
};

export const PIECES: PieceSource[] = [
  {
    id: 'cromatica-a',
    title: 'Escala cromática',
    subtitle: 'En blancas',
    group: 'escala',
    key: 0,
    time: [4, 4],
    tempo: 60,
    score: bars([...seq(UP, 'h'), "Do5:h'", ...seq(DOWN, 'h')], 2),
  },
  {
    id: 'escala-do',
    title: 'Escala de Do',
    subtitle: 'En negras',
    group: 'escala',
    key: 0,
    time: [4, 4],
    tempo: 72,
    score: 'Do4:q Re4:q Mi4:q Fa4:q | Sol4:q La4:q Si4:q Do5:q | Do5:q Si4:q La4:q Sol4:q | Fa4:q Mi4:q Re4:q Do4:q',
  },
];
