// Partituras: se piden a la API (con el código de familia) y se guardan para usarlas sin conexión.
import { api } from './api';
import { parseScore, type Score, type ScoreSource } from './music/score';
import { instrumentNow } from './music/instrumento';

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
  } catch {
    try {
      sources = JSON.parse(localStorage.getItem(KEY) ?? '[]') as ScoreSource[];
    } catch {
      sources = [];
    }
  }
  cache = sources.map(parseScore);
  return cache;
}

export async function pieceById(id: string): Promise<Score | undefined> {
  return (await loadPieces()).find((p) => p.id === id);
}
