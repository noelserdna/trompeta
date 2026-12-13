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
    this.info = { sampleRate: c.sampleRate, settings: this.stream.getAudioTracks()[0].getSettings() };
    const loop = () => {
      if (!this.analyser) return;
      this.analyser.getFloatTimeDomainData(this.buf);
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
