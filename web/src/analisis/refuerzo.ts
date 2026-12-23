// El refuerzo del gato: uno solo cada vez, elegido entre los candidatos del detector.
// Los textos salen siempre de plantillas: el niño nunca lee texto libre de una IA.
import { fullName } from '../games/words';
import type { GameEvent, State } from '../state';
import type { Skill } from '../music/curriculum';
import { detect, type Candidate } from './detector';

export interface Refuerzo {
  key: string;
  line: string; // lo que dice el gato en la portada
  motive: string; // para los mayores, en positivo y sin cifras
  contrast?: { a: string; b: string; skills: Skill[] };
  notes?: string[];
}

export function fromCandidate(c: Candidate, known: string[]): Refuerzo {
  if (c.kind === 'contraste') {
    const A = fullName(c.a, known);
    const B = fullName(c.b, known);
    const how = c.skills.includes('leer') && c.skills.includes('pistones') ? 'al leerlas y con los pistones' : c.skills.includes('pistones') ? 'con los pistones' : 'al leerlas';
    return {
      key: c.key,
      line: `${A} y ${B} se parecen mucho. ¡Vamos a distinguirlas!`,
      motive: `Está afianzando ${A} frente a ${B}: a veces se le cruzan ${how}.`,
      contrast: { a: c.a, b: c.b, skills: c.skills },
    };
  }
  const N = fullName(c.note, known);
  return {
    key: c.key,
    line: `Vamos a hacernos amigos de ${N}.`,
    motive: c.skill === 'pistones' ? `Los pistones de ${N} todavía le piden pensar un poco: los vamos a soltar.` : `Ya conoce ${N}, pero aún tarda en reconocerla: la vamos a hacer rápida.`,
    notes: [c.note],
  };
}

/** El refuerzo que toca ahora, o ninguno. `chosen` es la clave que eligió la IA, si la hay. */
export function currentRefuerzo(events: GameEvent[], st: State, chosen?: string | null, now = Date.now()): Refuerzo | null {
  const cands = detect(events, st, now);
  if (!cands.length) return null;
  const pick = (chosen && cands.find((c) => c.key === chosen)) || cands[0];
  return fromCandidate(pick, st.introduced);
}
