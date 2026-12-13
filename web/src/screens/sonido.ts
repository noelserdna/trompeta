// Prueba de sonido: la misma nota por cuatro vías. Se elige la que se oiga y la app la recuerda.
import { h, pressable } from '../ui/dom';
import { screen, show } from '../ui/common';
import { api } from '../api';
import { audio, loadSamples, playWritten, resumeAudio, setSoundMode, soundMode, takeTrail, type SoundMode } from '../audio/player';
import { afterSpeech, hush, say, voiceOn } from '../speech';

const WAYS: { mode: SoundMode; name: string; word: string }[] = [
  { mode: 'fichero', name: '1', word: 'Uno' },
  { mode: 'playback', name: '2', word: 'Dos' },
  { mode: 'auto', name: '3', word: 'Tres' },
  { mode: 'ambient', name: '4', word: 'Cuatro' },
];

const report = (result: string) =>
  void api('/diag', { method: 'POST', body: JSON.stringify({ kind: 'sonido', result, log: takeTrail() }) }).catch(() => undefined);

export function sonido(done: () => void): void {
  const before = soundMode();
  let round = 0;
  const msg = h('p', { style: 'font-size:22px;font-weight:700;max-width:760px;min-height:60px' }, 'Pulsa cada altavoz. Oirás la voz del gato y después dos notas. Elige uno en el que se oigan las notas.');
  // Aquí se usa «click» y no `tap`: Safari solo desbloquea el sonido al completar el toque.
  const click = (label: string, cls: string, fn: () => void) => {
    const b = h('button', { class: `btn ${cls}` }, label);
    pressable(b);
    b.addEventListener('click', fn);
    return b;
  };
  const row = (w: (typeof WAYS)[number]) => h('div', { class: 'opciones' },
    click(`🔊 Probar ${w.name}`, 'claro', async () => {
      const mine = ++round;
      hush();
      setSoundMode(w.mode, false);
      void resumeAudio();
      const ready = loadSamples();
      await new Promise((r) => setTimeout(r, 250));
      if (mine !== round) return;
      if (voiceOn()) say(w.word);
      await Promise.all([ready, afterSpeech()]);
      if (mine !== round) return;
      playWritten(67, 0.9);
      playWritten(72, 1.1, audio().currentTime + 1);
    }),
    click(`Con el ${w.name} se oyen`, 'turquesa', () => {
      round++;
      setSoundMode(w.mode, true);
      report(w.mode);
      done();
    }));
  show(screen(h('div', { class: 'centro-col lista-scroll' }, h('h1', {}, 'Prueba de sonido'), msg, ...WAYS.map(row),
    click('No se oyen con ninguno', 'fantasma peque', () => {
      round++;
      setSoundMode(before, false);
      report('ninguno');
      msg.textContent = 'Sube el volumen mientras suena una nota, en el iPad abre el Centro de control y comprueba que la campana no está tachada. Mira también que no haya auriculares ni altavoz Bluetooth conectados. Después, prueba otra vez.';
    }),
    click('Seguir sin elegir', 'fantasma peque', () => {
      round++;
      setSoundMode(before, false);
      done();
    }))), () => round++);
}
