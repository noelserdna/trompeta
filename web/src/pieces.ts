// Partituras: se piden a la API (con el código de familia) y se guardan para usarlas sin conexión.
import { api } from './api';
import { parseScore, type Score, type ScoreSource } from './music/score';

const KEY = 'trompeta.piezas';
let cache: Score[] | null = null;

export async function loadPieces(): Promise<Score[]> {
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
