// Partituras: se piden a la API (con el código de familia) y se guardan para usarlas sin conexión.
import { api } from './api';
import { parseScore, type Score, type ScoreSource } from './music/score';
import { instrumentNow } from './music/instrumento';
import { LEVELS, missingPieces } from './music/curriculum';

const KEY = 'trompeta.piezas';
let cache: Score[] | null = null;

/** Las piezas de la cuenta: las comunes y las escritas para su instrumento. */
export async function loadPieces(): Promise<Score[]> {
  return (await loadAll()).filter((p) => !p.instrument || p.instrument === instrumentNow());
}

async function loadAll(): Promise<Score[]> {
  if (cache) return cache;
  let sources: ScoreSource[] = [];
  try {
    sources = (await api<{ pieces: ScoreSource[] }>('/pieces')).pieces;
    localStorage.setItem(KEY, JSON.stringify(sources));
    markMissing(sources);
  } catch {
    try {
      sources = JSON.parse(localStorage.getItem(KEY) ?? '[]') as ScoreSource[];
      if (sources.length) markMissing(sources);
    } catch {
      sources = [];
    }
  }
  cache = sources.map(parseScore);
  return cache;
}

/** Los niveles con una partitura que esta familia no tiene se dan por hechos para no cortar el camino. */
function markMissing(sources: ScoreSource[]): void {
  const have = new Set(sources.map((s) => s.id));
  missingPieces.clear();
  for (const l of LEVELS) if (l.kind === 'pieza' && l.piece && !have.has(l.piece.id)) missingPieces.add(l.piece.id);
}

/** Se olvidan las partituras guardadas (al cambiar de familia). */
export function forgetPieces(): void {
  cache = null;
  missingPieces.clear();
  localStorage.removeItem(KEY);
}

export async function pieceById(id: string): Promise<Score | undefined> {
  return (await loadPieces()).find((p) => p.id === id);
}
