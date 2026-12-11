// Solo para desarrollo: dibuja todo el material para revisarlo a ojo. No entra en la compilación.
import { PIECES } from '../../src/pieces';
import { parseScore, badMeasures } from './music/score';
import { renderScore, renderNotes } from './ui/staff';
import { parseNote } from './music/notes';

const lab = document.getElementById('lab')!;
const row = document.createElement('div');
row.className = 'fila';
for (const ids of [['Do4'], ['Fa#4'], ['Sib3'], ['Fa#3'], ['Do6'], ['Sol4', 'Fa4', 'Mi4', 'Re4']]) {
  const d = document.createElement('div');
  d.append(renderNotes({ notes: ids.map(parseNote), labels: ids[0] === 'Do4', guides: true, highlight: ids.length > 1 ? 1 : undefined }).el);
  row.append(d);
}
lab.append(row);
for (const p of PIECES) {
  const score = parseScore(p);
  const t = document.createElement('h3');
  t.textContent = `${p.title} — ${p.subtitle} · compases mal: ${JSON.stringify(badMeasures(score))}`;
  lab.append(t, renderScore(score).el);
}
