// La parte de la app del refuerzo con IA: el resumen anonimizado que se manda, el estado y los ajustes.
import { api, ApiError } from '../api';
import { fullName } from '../games/words';
import { clefLabel, instrumentNow } from '../music/instrumento';
import { currentLevel, dayOf, type GameEvent, type State } from '../state';
import type { Homework } from '../homework';
import { detect, WINDOW_DAYS } from './detector';
import { fromCandidate } from './refuerzo';

export interface IaStatus {
  activa: boolean;
  pin: boolean;
  cifrado: boolean;
  clave: { ultimos4: string; desde: number; familia?: boolean } | null;
  plan: { id: string; fecha: number; elegido: string | null; motivo: string; resumen: string; ideas: { idea: string; porque: string }[] } | null;
  enCola: string | null;
  ultimoError: string | null;
}

const cacheKey = (p: string) => `trompeta.ia.${p}`;

export function cachedIa(profile: string): IaStatus | null {
  try {
    return JSON.parse(localStorage.getItem(cacheKey(profile)) ?? 'null') as IaStatus | null;
  } catch {
    return null;
  }
}

export async function loadIa(profile: string): Promise<IaStatus | null> {
  try {
    const s = await api<IaStatus>(`/ia/${profile}`);
    localStorage.setItem(cacheKey(profile), JSON.stringify(s));
    return s;
  } catch {
    return cachedIa(profile);
  }
}

/** La clave del refuerzo que eligió la IA, si su plan es reciente (los planes caducan a los 7 días). */
export function iaChoice(s: IaStatus | null, now = Date.now()): string | null {
  if (!s?.activa || !s.plan || now - s.plan.fecha > 7 * 86400000) return null;
  return s.plan.elegido;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
};

/**
 * Lo que se manda a la IA: sin nombre, sin títulos de piezas, sin el texto de los deberes y sin fechas.
 * Las notas van con el nombre que ve la cuenta (según su clave), para que la IA no tenga que traducir.
 */
export function buildResumen(events: readonly GameEvent[], st: State, hw: Homework | null, now = Date.now()) {
  const known = st.introduced;
  const since = now - WINDOW_DAYS * 86400000;
  const name = (id: string) => fullName(id, known);
  const cands = detect([...events], st, now);
  const per = new Map<string, { bien: number; aprendiendo: number; ms: number[] }>();
  const days14 = new Set<string>();
  let sessions14 = 0;
  for (const e of events) {
    if (e.ts > now - 14 * 86400000 && e.type === 'session') {
      sessions14++;
      days14.add(dayOf(e.ts));
    }
    if (e.type !== 'answer' || e.ts < since || e.data.seguido) continue;
    const k = String(e.data.item);
    const p = per.get(k) ?? { bien: 0, aprendiendo: 0, ms: [] };
    if (e.data.ok) {
      p.bien++;
      p.ms.push(Number(e.data.ms) || 0);
    } else p.aprendiendo++;
    per.set(k, p);
  }
  const done = Object.entries(st.refuerzosDone).map(([key, ts]) => ({ key, haceDias: Math.round((now - ts) / 86400000) }));
  return {
    instrumento: instrumentNow(),
    clave: clefLabel(),
    nivelActual: currentLevel(st).title,
    notasConocidas: known.map(name),
    candidatos: cands.slice(0, 6).map((c) => ({ key: c.key, tipo: c.kind, queVeLaApp: fromCandidate(c, known).motive, ...(c.kind === 'contraste' ? { vecesCruzadas: c.times, diasDistintos: c.days, en: c.skills } : { habilidad: c.skill, segundosMedianos: Math.round(c.medianMs / 100) / 10 }) })),
    porNota: [...per.entries()].map(([k, p]) => {
      const [id, skill] = k.split('|');
      return { nota: name(id), habilidad: skill, aciertos: p.bien, intentosSinAcertar: p.aprendiendo, segundosMedianosAlAcertar: Math.round(median(p.ms) / 100) / 10 };
    }),
    practica14dias: { sesiones: sessions14, diasDistintos: days14.size },
    deberes: hw ? { notas: hw.notes.map(name), hayPieza: !!hw.piece } : null,
    refuerzosYaHechos: done,
  };
}

/** Encola un análisis si toca (la cuenta tiene la IA activa, hay datos nuevos y el servidor lo permite). */
export async function maybeQueue(profile: string, events: readonly GameEvent[], st: State, hw: Homework | null, manual = false): Promise<'encolado' | string> {
  const s = cachedIa(profile);
  if (!manual) {
    if (!s?.activa || !s.clave || s.enCola) return 'no';
    const last = s.plan?.fecha ?? 0;
    const fresh = events.filter((e) => e.type === 'answer' && e.ts > last).length;
    if (fresh < 40 || Date.now() - last < 3 * 86400000) return 'no';
    if (!detect([...events], st).length) return 'no'; // sin candidatos no se gasta una llamada
  }
  try {
    await api(`/ia/${profile}/analizar`, { method: 'POST', body: JSON.stringify({ resumen: buildResumen(events, st, hw), manual }) });
    return 'encolado';
  } catch (err) {
    if (err instanceof ApiError) {
      try {
        return (JSON.parse(err.message.replace(/^API \d+: /, '')) as { error?: string }).error ?? 'error';
      } catch {
        return 'error';
      }
    }
    return 'sin_conexion';
  }
}

/** Llamadas con PIN. Devuelven null si va bien o el código de error. */
export async function withPin(path: string, method: string, body: Record<string, unknown>): Promise<string | null> {
  try {
    await api(path, { method, body: JSON.stringify(body) });
    return null;
  } catch (err) {
    if (err instanceof ApiError) {
      try {
        return (JSON.parse(err.message.replace(/^API \d+: /, '')) as { error?: string }).error ?? 'error';
      } catch {
        return 'error';
      }
    }
    return 'sin_conexion';
  }
}

export const setPin = (nuevo: string, pin?: string) => withPin('/ia/pin', 'POST', { nuevo, pin });
export const putKey = (profile: string, pin: string, clave: string) => withPin(`/ia/${profile}/clave`, 'PUT', { pin, clave });
export const removeKey = (profile: string, pin: string) => withPin(`/ia/${profile}/clave`, 'DELETE', { pin });
export const setActive = (profile: string, pin: string, activa: boolean) => withPin(`/ia/${profile}/activa`, 'PUT', { pin, activa });

export const IA_ERRORS: Record<string, string> = {
  pin: 'Ese código no es.',
  sin_pin: 'Primero crea el código del tutor.',
  tutor: 'El permiso del tutor ha caducado: vuelve a escribir el código.',
  ultimo_tutor: 'Es la única cuenta de tutor: no se puede borrar.',
  alta_cerrada: 'Ahora mismo solo el tutor puede crear cuentas.',
  pin_formato: 'El código del tutor son de 4 a 6 cifras.',
  demasiados_intentos: 'Demasiados intentos. Espera un minuto.',
  clave_formato: 'Eso no parece una clave de Anthropic (empieza por «sk-ant-»).',
  clave_no_vale: 'Anthropic dice que esa clave no vale.',
  sin_cifrado: 'Falta configurar el cifrado en el servidor.',
  sin_conexion: 'Sin conexión. Prueba otra vez.',
  pronto: 'Ya se analizó hace poco. Prueba mañana.',
  tope: 'Ya se han hecho muchos análisis este mes.',
  apagada: 'Activa primero la IA en esta cuenta.',
  sin_clave: 'Falta poner la clave de Anthropic.',
  perdido: 'El último análisis no terminó; se reintentará.',
  limite: 'Anthropic pidió esperar un poco; se reintentará.',
  rechazada: 'La IA no quiso responder a este análisis.',
};
