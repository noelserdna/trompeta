// Detector de tono por el método de McLeod (NSDF). Sin dependencias ni DOM: se prueba con vitest.
import { midiFromFrequency } from '../music/notes';

export interface PitchResult {
  freq: number;
  clarity: number; // 0–1: cuánto se parece la señal a un sonido con tono
  rms: number;
}

/** Frecuencias entre las que se busca. */
export type Range = [min: number, max: number];
export const LOW_RANGE: Range = [65, 700]; // bombardino: de Mi2 (82 Hz) a Si♭4 (466 Hz), con margen
const MIN_FREQ = 140; // por debajo de Mi3 real (164,8 Hz), la nota más grave de la trompeta
const MAX_FREQ = 1200; // por encima de Si♭5 real (932 Hz)

export function detectPitch(buf: Float32Array, sampleRate: number, minRms = 0.008, [minFreq, maxFreq]: Range = [MIN_FREQ, MAX_FREQ]): PitchResult | null {
  const n = buf.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / n);
  if (rms < minRms) return null;

  const maxTau = Math.min(Math.floor(sampleRate / minFreq), n >> 1);
  const minTau = Math.floor(sampleRate / maxFreq);
  const nsdf = new Float32Array(maxTau + 1);
  for (let tau = 0; tau <= maxTau; tau++) {
    let acf = 0;
    let m = 0;
    for (let i = 0; i < n - tau; i++) {
      const a = buf[i];
      const b = buf[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Máximos entre cruces por cero positivos; se elige el primero que llega al 90 % del mayor,
  // que es lo que evita saltar a la octava de abajo con el timbre rico del metal.
  const peaks: number[] = [];
  let tau = 1;
  while (tau < maxTau && nsdf[tau] > 0) tau++; // saltar el lóbulo inicial
  let best = -1;
  for (; tau < maxTau; tau++) {
    if (nsdf[tau] > 0) {
      if (best < 0 || nsdf[tau] > nsdf[best]) best = tau;
    } else if (best >= 0) {
      peaks.push(best);
      best = -1;
    }
  }
  if (best >= 0 && best < maxTau - 1) peaks.push(best);
  const usable = peaks.filter((p) => p >= minTau);
  if (!usable.length) return null;
  let top = 0;
  for (const p of usable) top = Math.max(top, nsdf[p]);
  if (top < 0.5) return null;
  const chosen = usable.find((p) => nsdf[p] >= 0.9 * top)!;

  // Interpolación parabólica para afinar más fino que una muestra.
  const y0 = nsdf[chosen - 1];
  const y1 = nsdf[chosen];
  const y2 = nsdf[chosen + 1];
  const denom = y0 - 2 * y1 + y2;
  const shift = denom !== 0 ? (0.5 * (y0 - y2)) / denom : 0;
  return { freq: sampleRate / (chosen + shift), clarity: y1, rms };
}

export interface StableNote {
  midi: number; // MIDI REAL (de concierto), entero
  cents: number; // desviación respecto a esa nota
  clarity: number;
}

/**
 * Convierte lecturas sueltas en «nota mantenida»: descarta el ataque y pide que la misma
 * nota se sostenga un rato. Se usa el semitono más cercano; la afinación solo informa.
 */
export class NoteTracker {
  private run: { midi: number; cents: number[]; since: number; clarity: number } | null = null;
  constructor(
    private holdMs = 280,
    private a4 = 440,
    private minClarity = 0.8,
  ) {}

  setA4(a4: number): void {
    this.a4 = a4;
  }

  reset(): void {
    this.run = null;
  }

  /** Devuelve la nota cuando lleva `holdMs` sonando estable; si no, null. */
  push(result: PitchResult | null, timeMs: number): StableNote | null {
    if (!result || result.clarity < this.minClarity) {
      this.run = null;
      return null;
    }
    const exact = midiFromFrequency(result.freq, this.a4);
    const nearest = Math.round(exact);
    const cents = (exact - nearest) * 100;
    if (!this.run || this.run.midi !== nearest) {
      this.run = { midi: nearest, cents: [cents], since: timeMs, clarity: result.clarity };
      return null;
    }
    this.run.cents.push(cents);
    this.run.clarity = Math.min(this.run.clarity, result.clarity);
    if (timeMs - this.run.since < this.holdMs) return null;
    const sorted = [...this.run.cents].sort((a, b) => a - b);
    return { midi: nearest, cents: sorted[sorted.length >> 1], clarity: this.run.clarity };
  }
}

/**
 * Golpe de lengua: avisa cuando el nivel cae claramente (menos del `dip` del pico reciente) y vuelve a
 * subir. Sirve para contar dos veces la misma nota picada, aunque no haya silencio en medio.
 */
export class Reattack {
  private peak = 0;
  private low = Infinity;
  private dipped = false;
  private at = 0;
  constructor(
    private dip = 0.55,
    private rise = 1.6,
    private halfLifeMs = 600,
    private floor = 0.004,
  ) {}

  push(level: number, timeMs: number): boolean {
    const dt = this.at ? timeMs - this.at : 0;
    this.at = timeMs;
    this.peak = Math.max(level, this.peak * Math.pow(0.5, dt / this.halfLifeMs));
    if (!this.dipped) {
      if (this.peak > this.floor * 2 && level < this.peak * this.dip) {
        this.dipped = true;
        this.low = level;
      }
      return false;
    }
    this.low = Math.min(this.low, level);
    if (level > Math.max(this.low * this.rise, this.floor) && level > this.peak * this.dip) {
      this.dipped = false;
      this.peak = level;
      return true;
    }
    return false;
  }
}
