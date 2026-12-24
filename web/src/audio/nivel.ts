// Nivel del micrófono para enseñarlo: en decibelios sobre el ruido de la habitación, de 0 a 1.

/** RMS → 0..1 por encima del suelo de ruido (dB): 6 dB sobre el ruido empieza, 42 dB llena. */
export function levelToUnit(rms: number, floorDb: number): number {
  const db = 20 * Math.log10(Math.max(rms, 1e-6));
  return Math.min(1, Math.max(0, (db - floorDb - 6) / 36));
}

/**
 * Sigue el ruido de la habitación (el mínimo, que sube despacio) y suaviza el nivel: sube rápido
 * y baja despacio, para que no parpadee entre notas picadas.
 */
export class LevelMeter {
  floorDb = -55;
  private smooth = 0;
  private at = 0;

  push(rms: number, timeMs: number): { unit: number; loud: boolean } {
    const dt = this.at ? Math.min(200, timeMs - this.at) : 16;
    this.at = timeMs;
    const db = 20 * Math.log10(Math.max(rms, 1e-6));
    // Baja enseguida con lo más callado; sube despacio, y solo con sonidos parecidos al ruido (no al tocar).
    if (db < this.floorDb) this.floorDb = Math.max(db, -75);
    else if (db < this.floorDb + 15) this.floorDb = Math.min(this.floorDb + (0.5 * dt) / 1000, -20);
    const unit = levelToUnit(rms, this.floorDb);
    const a = unit > this.smooth ? 0.5 : 0.08;
    this.smooth += (unit - this.smooth) * a;
    return { unit: this.smooth, loud: db > this.floorDb + 10 };
  }
}
