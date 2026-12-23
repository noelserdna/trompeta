// Validación de lo que devuelve la IA. Pura y sin tipos del Worker, para poder probarla.

export interface IaPlan {
  elegido: string | null;
  motivo: string;
  resumen: string;
  ideas: { idea: string; porque: string }[];
  modelo: string;
}

const clean = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Lo que diga la IA solo se acepta si cumple las reglas de la app. */
export function validatePlan(raw: unknown, candidateKeys: string[]): Omit<IaPlan, 'modelo'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const elegido = String(r.elegido ?? '');
  if (elegido !== 'ninguno' && !candidateKeys.includes(elegido)) return null;
  const motivo = clean(r.motivo, 260);
  const resumen = clean(r.resumen, 900);
  if (/[\d%]/.test(motivo) || /%/.test(resumen) || !resumen) return null;
  const ideas = (Array.isArray(r.ideas) ? r.ideas : []).slice(0, 3).map((x) => ({ idea: clean((x as { idea?: unknown }).idea, 220), porque: clean((x as { porque?: unknown }).porque, 220) })).filter((x) => x.idea);
  return { elegido: elegido === 'ninguno' ? null : elegido, motivo, resumen, ideas };
}

