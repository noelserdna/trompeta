// Afinador: lo lejos que está lo que suena de la nota pedida, para enseñarlo y decirlo igual.
import { sameValves, valvesForMidi, valvesLabel } from './fingerings';
import { displayName, fromMidi } from './notes';

/** Hasta dónde llega la columna: más de 7 semitonos ya va al extremo con flecha. */
export const SPAN = 7;

/**
 * Posición en la columna (−1 abajo … +1 arriba) para `d` semitonos de distancia. Escala logarítmica:
 * el centro muy ampliado (medio semitono ocupa un tercio de cada mitad) y los extremos apretados.
 */
export function pos(d: number): number {
  const p = (Math.sign(d) * Math.log(1 + 4 * Math.abs(d))) / Math.log(1 + 4 * SPAN);
  return Math.max(-1, Math.min(1, p));
}

export type Zona = 'verde' | 'ambar' | 'lejos';
/** Zona con histéresis: se entra en verde a 0,25 y se sale a 0,32, para que no parpadee. */
export function zone(d: number, prev?: Zona): Zona {
  const a = Math.abs(d);
  if (a < (prev === 'verde' ? 0.32 : 0.25)) return 'verde';
  return a < 0.5 ? 'ambar' : 'lejos';
}

export type Consejo = 'bien' | 'alta' | 'baja' | 'aire+' | 'aire-' | 'pistones';
/** Qué hay que cambiar: nada, la afinación, el aire (mismos pistones, otro «piso») o los pistones. */
export function classify(heard: number, target: number, cents = 0): Consejo {
  if (heard === target) return cents > 30 ? 'alta' : cents < -30 ? 'baja' : 'bien';
  if (sameValves(valvesForMidi(heard), valvesForMidi(target))) return heard > target ? 'aire-' : 'aire+';
  return 'pistones';
}

/** La frase que va con el consejo (la misma idea que enseña la columna). */
export function advice(c: Consejo, heard: number, target: number): string {
  const want = displayName(fromMidi(target));
  switch (c) {
    case 'bien':
      return '✓ ¡Bien!';
    case 'alta':
      return 'Un pelín alta: relaja un poco los labios.';
    case 'baja':
      return 'Un pelín baja: aire un poco más rápido.';
    case 'aire-':
      return `Pistones bien, pero sale más aguda: aire más lento y ancho, labios sueltos.`;
    case 'aire+':
      return `Pistones bien, pero sale más grave: aire más rápido, labios más firmes.`;
    default:
      return `Te oigo ${displayName(fromMidi(heard))}. Busca ${want} (${valvesLabel(valvesForMidi(target))}): ${heard > target ? 'más grave' : 'más aguda'}.`;
  }
}

/**
 * Suaviza la altura que se oye: mediana de tres (quita saltos de octava sueltos) y media móvil de
 * unos 90 ms. Si salta de verdad (más de 1,5 semitonos tres lecturas seguidas), se coloca de golpe.
 */
export class Smoother {
  private last: number[] = [];
  private value: number | null = null;
  private at = 0;
  private jumps = 0;

  reset(): void {
    this.last = [];
    this.value = null;
    this.jumps = 0;
  }

  push(x: number, timeMs: number): number {
    this.last.push(x);
    if (this.last.length > 3) this.last.shift();
    const m = [...this.last].sort((a, b) => a - b)[this.last.length >> 1];
    const dt = this.at ? Math.max(1, timeMs - this.at) : 16;
    this.at = timeMs;
    if (this.value === null) return (this.value = m);
    if (Math.abs(m - this.value) > 1.5) {
      if (++this.jumps >= 3) {
        this.jumps = 0;
        return (this.value = m);
      }
      return this.value;
    }
    this.jumps = 0;
    this.value += (m - this.value) * (1 - Math.exp(-dt / 90));
    return this.value;
  }
}
