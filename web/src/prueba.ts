// Página de prueba para el iPad de Laura: comprueba sonido, micrófono, detección de la trompeta
// y pistones, y envía un informe para ajustar la app antes de construir encima.
import './style.css';
import { api, captureCodeFromUrl, familyCode } from './api';
import { h, tap, wait } from './ui/dom';
import { createValves } from './ui/valves';
import { audio, playWritten, unlockAudio, loadSamples, click } from './audio/player';
import { Mic } from './audio/mic';
import { NoteTracker } from './audio/pitch';
import { displayName, fromMidi } from './music/notes';
import { isEuph, setInstrument, transposition, type Clef, type Instrument } from './music/instrumento';
import { valvesForMidi, valvesLabel } from './music/fingerings';

captureCodeFromUrl();

// Usa el instrumento y la clave de la cuenta abierta en la app, para que las notas se llamen igual
// que en «Toco libre» y en las sesiones.
const cuenta = (() => {
  try {
    const id = localStorage.getItem('trompeta.perfil');
    const all = JSON.parse(localStorage.getItem('trompeta.perfiles') ?? '[]') as { id: string; nick: string; instrument?: Instrument; clef?: Clef }[];
    return all.find((p) => p.id === id) ?? null;
  } catch {
    return null;
  }
})();
setInstrument(cuenta?.instrument, cuenta?.clef);

const report: Record<string, unknown> = {
  ua: navigator.userAgent,
  standalone: (navigator as unknown as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches,
  audioSession: 'audioSession' in navigator,
  screen: `${screen.width}x${screen.height}@${devicePixelRatio}`,
  maxTouchPoints: navigator.maxTouchPoints,
  answers: {} as Record<string, string>,
  notes: [] as unknown[],
  valves: { maxSimultaneous: 0, cancels: 0, chords: [] as string[] },
  errors: [] as string[],
};
const answers = report.answers as Record<string, string>;
window.addEventListener('error', (e) => (report.errors as string[]).push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => (report.errors as string[]).push(String(e.reason)));

const app = document.getElementById('prueba')!;
const card = (title: string, ...kids: (Node | string)[]) => h('section', { class: 'tarjeta' }, h('h2', {}, title), ...kids);
const btn = (label: string, fn: () => void, cls = '') => {
  const b = h('button', { class: `btn peque ${cls}` }, label);
  tap(b, fn);
  return b;
};
/** Pregunta de sí/no que queda en el informe. */
const ask = (key: string, text: string, options = ['Sí', 'No']) => {
  const row = h('div', { class: 'preg' }, h('span', {}, text));
  options.forEach((o) => {
    const b = h('button', {}, o);
    tap(b, () => {
      answers[key] = o;
      row.querySelectorAll('button').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    row.append(b);
  });
  return row;
};

// 1. Sonido ---------------------------------------------------------------
const soundState = h('p', { class: 'dato' }, 'Toca «Empezar» para activar el sonido.');
const sonido = card(
  '1 · Sonido',
  h('p', {}, 'Pon el iPad con el interruptor de silencio activado y el volumen a la mitad.'),
  h('div', { class: 'fila' },
    btn('Empezar', async () => {
      await unlockAudio();
      await loadSamples();
      report.sampleRate = audio().sampleRate;
      report.baseLatency = audio().baseLatency;
      report.outputLatency = (audio() as AudioContext & { outputLatency?: number }).outputLatency;
      soundState.textContent = `Sonido activo · ${audio().sampleRate} Hz · estado ${audio().state}`;
    }),
    btn('Do grave', () => playWritten(60), 'claro'),
    btn('Sol', () => playWritten(67), 'claro'),
    btn('Do agudo', () => playWritten(72), 'claro'),
    btn('Metrónomo', () => {
      const t = audio().currentTime;
      for (let i = 0; i < 8; i++) click(t + i * 0.5, i % 4 === 0);
    }, 'claro'),
  ),
  soundState,
  ask('suenaEnSilencio', '¿Se oye con el iPad en silencio?'),
  ask('suenaTrompeta', '¿Suena a trompeta de verdad?'),
);

// 2. Micrófono ------------------------------------------------------------
const mic = new Mic();
const tracker = new NoteTracker(280);
const big = h('div', { class: 'nota-grande' }, '—');
const detail = h('p', { class: 'dato' }, 'Micrófono apagado.');
const level = h('i');
const micInfo = h('pre', {}, '');
let lastStable = '';
let clipFrames = 0;
let frames = 0;
let pitched = 0;
let recording: { target: string; got: Record<string, number>; cents: number[] } | null = null;

async function startMic() {
  try {
    const info = await mic.start((r, lvl, clipped, t) => {
      frames++;
      if (clipped) clipFrames++;
      level.style.width = Math.min(100, lvl * 300) + '%';
      level.classList.toggle('satura', clipped);
      if (r) pitched++;
      const stable = tracker.push(r, t);
      if (stable) {
        const written = stable.midi + transposition();
        const inRange = written >= 54 && written <= 84;
        const name = label(written);
        big.textContent = name;
        detail.textContent = `${stable.cents > 0 ? '+' : ''}${stable.cents.toFixed(0)} cents · pistones ${inRange ? valvesLabel(valvesForMidi(written)) : '—'} · claridad ${stable.clarity.toFixed(2)}`;
        lastStable = name;
        if (recording) {
          recording.got[name] = (recording.got[name] ?? 0) + 1;
          recording.cents.push(Math.round(stable.cents));
        }
      } else if (!r) {
        big.textContent = '—';
      }
    }, isEuph() ? 'grave' : 'normal');
    micInfo.textContent = JSON.stringify(info, null, 1);
    report.mic = info;
    detail.textContent = 'Escuchando… toca una nota larga.';
  } catch (err) {
    report.micError = String(err);
    detail.innerHTML = `<span class="mal">No se pudo abrir el micrófono: ${String(err)}</span>`;
  }
}
function stopMic() {
  mic.stop();
  report.micStats = { frames, pitched, clipFrames };
  detail.textContent = 'Micrófono apagado.';
  big.textContent = '—';
}

const microfono = card(
  '2 · Micrófono',
  h('p', {}, 'Laura a un metro del iPad. Que toque notas largas: aquí debe salir la nota que lee en su partitura.'),
  h('div', { class: 'fila' }, btn('Abrir micrófono', () => void startMic(), 'turquesa'), btn('Cerrar micrófono', stopMic, 'claro')),
  big,
  detail,
  h('div', { class: 'barra' }, level),
  ask('permisoCadaVez', '¿Pide permiso cada vez que abres la página?'),
  ask('notaCorrecta', '¿Acierta la nota que toca?', ['Siempre', 'A veces', 'Nunca']),
  ask('seSatura', '¿La barra se pone roja al tocar fuerte?'),
  h('div', { class: 'fila' },
    btn('Sonar Sol con el micro abierto', () => playWritten(67), 'claro'),
  ),
  ask('sonidoConMicro', 'Con el micro abierto, ¿el sonido de la app se oye peor o más bajo?', ['Igual', 'Peor', 'Nada']),
  ask('sonidoTrasCerrar', 'Tras cerrar el micro, ¿vuelve a sonar bien?'),
  micInfo,
);

// 3. Grabar las notas de Laura -------------------------------------------
/** Nombre de una nota guardada tal como la lee la cuenta abierta (en clave de fa, la nota que suena). */
function label(written: number): string {
  return displayName(fromMidi(written)) + (written < 60 ? ' grave' : written >= 72 ? ' agudo' : '');
}
const TARGETS: [string, number][] = [67, 65, 64, 62, 60].map((m) => [label(m), m]);
const recState = h('p', { class: 'dato' }, 'Con el micrófono abierto, pulsa una nota y que la toque 4 segundos.');
async function record(name: string, written: number) {
  if (!mic.active) await startMic();
  if (!mic.active) return;
  recording = { target: name, got: {}, cents: [] };
  const stream = (mic as unknown as { stream: MediaStream }).stream;
  let chunks: Blob[] = [];
  let recorder: MediaRecorder | null = null;
  try {
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.start();
  } catch (err) {
    (report.errors as string[]).push('MediaRecorder: ' + String(err));
  }
  for (let s = 4; s > 0; s--) {
    recState.textContent = `Grabando ${name}… ${s}`;
    await wait(1000);
  }
  const result = recording;
  recording = null;
  (report.notes as unknown[]).push({ target: name, written, got: result.got, cents: result.cents.slice(0, 40) });
  const best = Object.entries(result.got).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'nada';
  recState.innerHTML = `Pedí <b>${name}</b> y oí <b class="${best === name ? 'ok' : 'mal'}">${best}</b>.`;
  if (recorder) {
    await new Promise<void>((r) => {
      recorder!.onstop = () => r();
      recorder!.stop();
    });
    const blob = new Blob(chunks, { type: recorder.mimeType });
    chunks = [];
    const ext = recorder.mimeType.includes('mp4') ? 'm4a' : 'webm';
    try {
      await api(`/recordings/prueba/${Date.now()}-${name}.${ext}`, { method: 'PUT', body: blob, headers: { 'content-type': recorder.mimeType } });
      recState.innerHTML += ' <span class="ok">Grabación guardada.</span>';
    } catch (err) {
      recState.innerHTML += ` <span class="mal">No se guardó (${String(err)}).</span>`;
    }
  }
}
const grabar = card(
  '3 · Grabar cinco notas',
  h('p', {}, 'Estas grabaciones se guardan en vuestra cuenta y sirven para afinar la app con el sonido real de Laura.'),
  h('div', { class: 'fila' }, ...TARGETS.map(([n, m]) => btn(n, () => void record(n, m), 'claro'))),
  recState,
);

// 4. Pistones -------------------------------------------------------------
const vstats = report.valves as { maxSimultaneous: number; cancels: number; chords: string[] };
const vState = h('p', { class: 'dato' }, 'Pulsa los pistones con tres dedos a la vez.');
const valves = createValves((v) => {
  vState.textContent = `Posición: ${valvesLabel(v)}`;
  vstats.chords.push(valvesLabel(v));
  if (vstats.chords.length > 60) vstats.chords.shift();
});
const active = new Set<number>();
valves.el.addEventListener('pointerdown', (e) => {
  active.add(e.pointerId);
  vstats.maxSimultaneous = Math.max(vstats.maxSimultaneous, active.size);
}, true);
const release = (e: PointerEvent) => active.delete(e.pointerId);
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', (e) => {
  vstats.cancels++;
  release(e);
});
const pistones = card(
  '4 · Pistones',
  valves.el,
  vState,
  ask('tresDedos', '¿Responden los tres dedos a la vez sin que el iPad cambie de app?'),
);

// 5. Enviar ---------------------------------------------------------------
const sendState = h('p', { class: 'dato' }, familyCode() ? '' : 'Falta el código de familia: abre el enlace que te pasé.');
const enviar = card(
  '5 · Enviar el resultado',
  h('div', { class: 'fila' },
    btn('Enviar', async () => {
      report.micStats = { frames, pitched, clipFrames };
      report.lastStable = lastStable;
      report.audioState = audio().state;
      try {
        await api('/diag', { method: 'POST', body: JSON.stringify(report) });
        sendState.innerHTML = '<span class="ok">Enviado. ¡Gracias!</span>';
      } catch (err) {
        sendState.innerHTML = `<span class="mal">No se pudo enviar: ${String(err)}</span>`;
      }
    }),
  ),
  sendState,
);

app.append(
  h('h1', { style: 'font-size:32px' }, 'Prueba del iPad'),
  h('p', { style: 'font-size:18px;font-weight:700' }, cuenta ? `Cuenta: ${cuenta.nick} · ${isEuph() ? `bombardino, clave de ${cuenta.clef ?? 'sol'}` : 'trompeta'}` : 'Sin cuenta abierta: las notas se nombran como en la trompeta.'),
  h('p', { style: 'font-size:18px;opacity:.85' }, 'Cinco comprobaciones rápidas con Laura y su trompeta. Hazla una vez en Safari y otra con la app instalada en la pantalla de inicio.'),
  sonido, microfono, grabar, pistones, enviar,
);
