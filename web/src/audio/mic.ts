// Micrófono: se abre solo mientras se toca y se cierra al salir, porque en iPadOS capturar
// cambia la sesión de audio y empeora el sonido del altavoz.
import { audio, resumeAudio, setMicOpen, setPlaybackSession } from './player';
import { detectPitch, LOW_RANGE, type PitchResult } from './pitch';

export interface MicInfo {
  sampleRate: number;
  settings: MediaTrackSettings;
}

export class Mic {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private sink: GainNode | null = null;
  private buf = new Float32Array(2048);
  private raf = 0;
  info: MicInfo | null = null;
  /** Si se pone, recibe las muestras de cada fotograma y no se busca la nota (para las palmadas). */
  onBuffer: ((buf: Float32Array, sampleRate: number, nowSec: number) => void) | null = null;
  /** El micrófono se ha cortado sin que lo cerremos (iOS lo quita, otra app, una llamada…). */
  onEnd: ((why: string) => void) | null = null;
  private cut(why: string): void {
    if (!this.stream) return;
    const cb = this.onEnd;
    this.stop();
    cb?.(why);
  }

  get active(): boolean {
    return !!this.stream;
  }

  async start(onFrame: (r: PitchResult | null, level: number, clipped: boolean, timeMs: number) => void, range: 'normal' | 'grave' = 'normal'): Promise<MicInfo> {
    await resumeAudio();
    // Safari rechaza capturar («AudioSession category is not compatible with audio capture») si la
    // sesión está en modo solo reproducción: hay que pasarla a reproducir y grabar ANTES de pedir el micro.
    setMicOpen(true);
    setPlaybackSession('play-and-record');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    } catch (err) {
      setMicOpen(false);
      setPlaybackSession();
      throw err;
    }
    const c = audio();
    await resumeAudio();
    this.source = c.createMediaStreamSource(this.stream);
    this.analyser = c.createAnalyser();
    // Una nota grave tarda más en repetirse: hace falta escuchar un trozo el doble de largo.
    this.analyser.fftSize = range === 'grave' ? 4096 : 2048;
    this.buf = new Float32Array(this.analyser.fftSize);
    this.source.connect(this.analyser);
    // Safari no procesa un nodo que no llega a la salida: se conecta con volumen cero para que el
    // analizador reciba el micrófono (sin esto todas las lecturas salían vacías en el iPad).
    this.sink = c.createGain();
    this.sink.gain.value = 0;
    this.analyser.connect(this.sink).connect(c.destination);
    const track = this.stream.getAudioTracks()[0];
    this.info = { sampleRate: c.sampleRate, settings: track.getSettings() };
    // Vigilancia: si el sistema nos quita el micro, avisar en vez de seguir diciendo «te escucho».
    track.onended = () => this.cut('ended');
    let mutedAt = 0;
    track.onmute = () => (mutedAt = performance.now());
    track.onunmute = () => (mutedAt = 0);
    let zeroSince = 0;
    let stoppedSince = 0;
    const loop = () => {
      if (!this.analyser) return;
      const now = performance.now();
      if (mutedAt && now - mutedAt > 1500) return this.cut('mute');
      if (c.state !== 'running') {
        if (!stoppedSince) {
          stoppedSince = now;
          void resumeAudio();
        } else if (now - stoppedSince > 6000) return this.cut(c.state); // la voz del gato lo interrumpe un momento
      } else stoppedSince = 0;
      this.analyser.getFloatTimeDomainData(this.buf);
      // Analizador «muerto» en Safari: muestras exactamente a cero durante más de 2 s.
      let any = false;
      for (let i = 0; i < this.buf.length; i += 16) if (this.buf[i] !== 0) { any = true; break; }
      if (any) zeroSince = 0;
      else if (!zeroSince) zeroSince = now;
      else if (now - zeroSince > 2000) return this.cut('ceros');
      if (this.onBuffer) {
        this.onBuffer(this.buf, c.sampleRate, performance.now() / 1000);
        this.raf = requestAnimationFrame(loop);
        return;
      }
      let peak = 0;
      let sum = 0;
      for (let i = 0; i < this.buf.length; i++) {
        const v = Math.abs(this.buf[i]);
        if (v > peak) peak = v;
        sum += v * v;
      }
      onFrame(detectPitch(this.buf, c.sampleRate, 0.008, range === 'grave' ? LOW_RANGE : undefined), Math.sqrt(sum / this.buf.length), peak > 0.98, performance.now());
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    return this.info;
  }

  /** Copia de las últimas muestras, para grabar. */
  snapshot(): Float32Array {
    return this.buf.slice();
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    const track = this.stream?.getAudioTracks()[0];
    if (track) track.onended = track.onmute = track.onunmute = null;
    this.source?.disconnect();
    this.sink?.disconnect();
    this.sink = null;
    setMicOpen(false);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.source = null;
    this.analyser = null;
    // Devolver la sesión a reproducción para recuperar volumen y calidad en el altavoz.
    setPlaybackSession();
  }
}
