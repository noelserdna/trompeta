// Palmadas de verdad: golpes cortos que destacan sobre el ruido de la habitación.
//
// Se le pasan las muestras recientes del micrófono en cada fotograma (se solapan entre sí) y solo
// mira las nuevas. El umbral se adapta al ruido de fondo, y tras una palmada espera un poco para
// no contar dos veces su eco.

export class ClapDetector {
  private lastTime = -1;
  private lastClap = -Infinity;
  private floor = 0.01; // ruido de fondo (media del valor absoluto, lenta)
  private armed = true; // hay que bajar del umbral antes de contar otra

  constructor(
    private readonly refractory = 0.11,
    private readonly minLevel = 0.06,
  ) {}

  /** `now` en segundos: el instante de la última muestra del bloque. Devuelve cuándo hubo palmadas. */
  push(buf: Float32Array, sampleRate: number, now: number): number[] {
    const n = buf.length;
    const fresh = this.lastTime < 0 ? n : Math.min(n, Math.max(0, Math.round((now - this.lastTime) * sampleRate)));
    this.lastTime = now;
    const found: number[] = [];
    for (let i = n - fresh; i < n; i++) {
      const v = Math.abs(buf[i]);
      const threshold = Math.max(this.minLevel, this.floor * 8);
      const t = now - (n - 1 - i) / sampleRate;
      if (v >= threshold) {
        if (this.armed && t - this.lastClap >= this.refractory) {
          found.push(t);
          this.lastClap = t;
        }
        this.armed = false;
      } else {
        if (v < threshold * 0.5) this.armed = true;
        // El fondo solo aprende de lo que no es palmada, y despacio.
        if (t - this.lastClap > 0.25) this.floor += (v - this.floor) * 0.0005;
      }
    }
    return found;
  }
}
