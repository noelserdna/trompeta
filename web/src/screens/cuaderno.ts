// Mi cuaderno de piezas: los ejercicios de Daniel y las partituras de la banda. Una colección
// personal, sin rangos: lo que se gana aquí es música para tocar.
import { h, tap } from '../ui/dom';
import { cat, screen, show, topBar } from '../ui/common';
import { store } from '../store';
import { loadPieces } from '../pieces';
import { excerpt, type Score } from '../music/score';
import { pieza } from './pieza';
import { inicio } from './inicio';

export async function cuaderno(): Promise<void> {
  const list = h('div', { class: 'lista-scroll' }, h('p', { style: 'font-size:22px;font-weight:700;text-align:center;padding:30px' }, 'Abriendo el cuaderno…'));
  show(screen(topBar('Mi cuaderno de piezas', () => void inicio(), cat('guia', 60)), list));
  const pieces = await loadPieces();
  if (!pieces.length) {
    list.replaceChildren(h('p', { style: 'font-size:22px;font-weight:700;text-align:center;padding:30px' }, 'No he podido abrir el cuaderno. Hace falta conexión la primera vez.'));
    return;
  }
  const row = (icon: string, title: string, sub: string, score: Score) => {
    const times = store.state.piecesDone[score.id] ?? 0;
    const b = h('button', { class: 'tarjeta fila-pieza' }, h('span', { class: 'icono' }, times ? '⭐' : icon), h('div', {}, h('b', {}, title), h('span', {}, sub + (times ? ` · tocada ${times} ${times === 1 ? 'vez' : 'veces'}` : ''))));
    tap(b, () => pieza({ score, title, doneKey: score.id, onExit: () => void cuaderno() }));
    return b;
  };
  const rows: HTMLElement[] = [];
  for (const p of pieces) {
    if (p.sections?.length) {
      rows.push(row('🎼', p.title, `${p.subtitle} · entera`, p));
      for (const s of p.sections) rows.push(row('🎵', `${p.title} · ${s.name}`, `Compases ${s.from + 1} a ${s.to}`, excerpt(p, s.from, s.to)));
    } else rows.push(row(p.group === 'escala' ? '🪜' : '🎼', p.title, p.subtitle, p));
  }
  list.replaceChildren(...rows);
}
