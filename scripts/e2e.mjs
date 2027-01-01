// Recorrido completo de la app en Chrome a tamaño de iPad, con capturas.
// Uso: node scripts/e2e.mjs URL_BASE CODIGO carpeta_capturas [trompeta|bombardino] [negro|naranja] [fa|faSib|sol]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [base, code, out, instrument = 'trompeta', fur = 'negro', clefArg] = process.argv.slice(2);
const clef = instrument === 'bombardino' ? clefArg ?? 'fa' : 'sol';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true, permissions: ['microphone'] });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => m.type() === 'error' && problems.push('consola: ' + m.text()));
page.on('pageerror', (e) => problems.push('error: ' + e.message));
let shot = 0;
const snap = async (name) => page.screenshot({ path: `${out}/${String(++shot).padStart(2, '0')}-${name}.png` });
// Fuera de zonas con desplazamiento los botones responden al apoyar el dedo; dentro, al toque completo.
const press = async (sel, opts) => {
  const loc = page.locator(sel).first();
  await loc.waitFor();
  if (await loc.evaluate((el) => !!el.closest('.mayores, .lista-scroll, .inicio .centro'))) return loc.click();
  return loc.dispatchEvent('pointerdown', { button: 0, bubbles: true, ...opts });
};
const byText = (cls, text) => `${cls}:text-is("${text}")`;
const pause = (ms) => page.waitForTimeout(ms);

await page.goto(`${base}/`);
await page.evaluate(() => localStorage.setItem('trompeta.debug', '1'));
await page.evaluate((c) => { location.hash = 'k=' + c; }, code);
await page.waitForSelector('.perfil');
await page.waitForSelector('.perfiles');
await pause(600);
await snap('perfiles');

// Perfil nuevo
await press('.perfil:has-text("Nuevo")');
await page.fill('input.campo', 'Prueba');
await snap('nuevo-perfil');
await press('.btn:has-text("¡Vamos!")');
await pause(300);
await snap('instrumento');
await press(`[data-inst="${instrument}"]`);
await pause(300);
await snap('gato');
await press(`[data-gato="${fur}"]`);
await page.waitForSelector('text=¿Quieres una clave secreta?');
await snap('clave');
await press('.btn:has-text("Ahora no")');
await page.waitForSelector('.inicio');
await pause(500);
if (instrument === 'bombardino' && clef !== 'fa') {
  // La cuenta se crea en clave de fa; se cambia como lo haría un mayor y se vuelve a entrar.
  // (el instrumento y la clave de lectura los cambia el tutor: primero su permiso)
  await page.evaluate(async ([c, pin]) => {
    const id = localStorage.getItem('trompeta.perfil');
    const all = JSON.parse(localStorage.getItem('trompeta.perfiles'));
    const p = { ...all.find((x) => x.id === id), clef: c };
    const H = { 'content-type': 'application/json', 'x-familia': localStorage.getItem('trompeta.codigo') ?? '' };
    let r = await fetch('/api/familia/tutor', { method: 'POST', headers: H, body: JSON.stringify({ pin }) });
    if (r.status === 409) r = await fetch('/api/familia/pin', { method: 'POST', headers: H, body: JSON.stringify({ nuevo: pin }) });
    const { token } = await r.json();
    await fetch('/api/profiles', { method: 'POST', headers: { ...H, 'x-tutor': token }, body: JSON.stringify(p) });
    await fetch('/api/familia/tutor', { method: 'DELETE', headers: { ...H, 'x-tutor': token } });
    localStorage.setItem('trompeta.perfiles', JSON.stringify(all.map((x) => (x.id === id ? p : x))));
  }, [clef, process.env.TUTOR_PIN ?? '4321']);
  await page.reload();
  await page.waitForSelector('.inicio, .perfiles');
  if (await page.locator('.perfiles').count()) await press('.perfil:has-text("Prueba")');
  await page.waitForSelector('.inicio');
  await pause(500);
}
await snap('inicio');

// Primera sesión
await press('.btn:has-text("Empezar")');
const NAMES = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
const parse = (id) => { const m = /^(Do|Re|Mi|Fa|Sol|La|Si)(#|b)?(\d)$/.exec(id); return { letter: NAMES.indexOf(m[1]), acc: m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0, name: m[1] }; };
const VALVES = { Sol4: [], Fa4: [1], Mi4: [1, 2], Re4: [1, 3], Do4: [], 'Fa#4': [2] };
let failedOnce = { leer: false, pistones: false, colocar: false };
const seen = new Set();
// En clave de fa hay que nombrar lo que se lee: una novena mayor más abajo.
const BASS = { Sol4: 'Fa3', Fa4: 'Mib3', Mi4: 'Re3', Re4: 'Do3', Do4: 'Sib2', 'Fa#4': 'Mi3' };
async function answerName(id, wrong = false) {
  const n = parse(clef === 'fa' ? BASS[id] : id);
  const label = wrong ? NAMES[(n.letter + 1) % 7] : n.name;
  if (!wrong && n.acc) await press(`.tecla.alt[data-acc="${n.acc}"]`);
  await press(`.tecla:not(.alt):text-matches("^${label}[♯♭]?$")`);
}
async function playSession(maxSteps = 60) {
  for (let i = 0; i < maxSteps; i++) {
    await pause(250);
    if (await page.locator('.centro-col h1').count()) return true;
    const q = JSON.parse(await page.evaluate(() => document.body.dataset.q ?? 'null'));
    if (!q) continue;
    if (!seen.has(q.kind)) { seen.add(q.kind); await pause(400); await snap('pregunta-' + q.kind); }
    if (q.kind === 'aprende') { await press('.btn:has-text("Ya la tengo")'); continue; }
    if (q.kind === 'leer') {
      const wrong = !failedOnce.leer && !q.retry && !q.help;
      await answerName(q.note, wrong);
      if (!wrong && !seen.has('acierto')) { seen.add('acierto'); await pause(450); await snap('acierto-confeti'); }
      if (wrong) { failedOnce.leer = true; await pause(500); await snap('casi-leer'); await press('.hoja .btn:has-text("Otra vez")'); await pause(300); await snap('reintento-con-ayuda'); await answerName(q.note); }
      await pause(1300); continue;
    }
    if (q.kind === 'pistones') {
      const wrong = !failedOnce.pistones && !q.retry;
      const v = wrong ? [3] : VALVES[q.note];
      for (const x of v) await press(`.piston[data-piston="${x}"]`);
      await press('.btn:has-text("Soplar")');
      if (wrong) { failedOnce.pistones = true; await pause(500); await snap('casi-pistones'); await press('.hoja .btn:has-text("Otra vez")'); await pause(300); for (const x of VALVES[q.note]) await press(`.piston[data-piston="${x}"]`); await press('.btn:has-text("Soplar")'); }
      await pause(1300); continue;
    }
    if (q.kind === 'colocar') {
      const step = Number(await page.evaluate(() => document.body.dataset.step));
      const y = await page.evaluate((s) => window.__yFor(s), step);
      const box = await page.locator('.papel .pentagrama').boundingBox();
      await page.locator('.papel > div').first().dispatchEvent('pointerdown', { clientX: box.x + box.width / 2, clientY: y, pointerId: 1, bubbles: true });
      await pause(200);
      if (!seen.has('colocada')) { seen.add('colocada'); await snap('colocar-puesta'); }
      const { acc } = parse(clef === 'fa' ? BASS[q.note] : q.note);
      if (acc) await page.locator('button').filter({ hasText: acc > 0 ? '♯' : '♭' }).first().click();
      await press('.btn:has-text("¡Listo!")');
      await pause(1300); continue;
    }
    if (q.kind === 'oido' || q.kind === 'direccion') {
      const a = await page.evaluate(() => document.body.dataset.a);
      await press(`.opciones .btn:has-text("${a}")`);
      await pause(1900); continue;
    }
    if (q.kind === 'seguido') { for (const id of q.notes) { await answerName(id); await pause(250); } await pause(1000); continue; }
  }
  return false;
}
console.log('sesión 1 terminada:', await playSession());
await pause(600);
await snap('fin-sesion');
await press('.btn:has-text("Ahora tócalo")');
await pause(400);
await snap('antes-de-tocar');
await press('.btn:has-text("¡Vamos!")');
await pause(500);
await snap('tocar');
await press('.btn:has-text("Escúchame")');
await pause(1200);
await snap('tocar-escuchando');
for (let i = 0; i < 6; i++) { if (await page.locator('.btn:has-text("Ya la toqué")').count()) { await press('.btn:has-text("Ya la toqué")'); await pause(300); } }
await pause(500);
await snap('despedida');
await press('.btn:has-text("Terminar")');
await page.waitForSelector('.inicio');
await pause(400);

// Dos sesiones más para avanzar el nivel
for (let s = 2; s <= 3; s++) {
  await press('.lado .btn');
  console.log(`sesión ${s} terminada:`, await playSession());
  await pause(500);
  if (await page.locator('.btn:has-text("Hoy no tengo")').count()) await press('.btn:has-text("Hoy no tengo")');
  else await press('.centro-col .btn');
  await pause(500);
  await snap(`despedida-${s}`);
  await press('.btn:has-text("Terminar")');
  await page.waitForSelector('.inicio');
  await pause(400);
}
await snap('inicio-con-avance');

// Cuaderno y partitura
await press('.atajo:has-text("Mi cuaderno")');
await page.waitForSelector('.pieza-card');
await pause(300);
await snap('cuaderno');
await press('.pieza-card:has-text("Escala cromática A")');
await pause(600);
await snap('partitura');
await press('[data-paso="pistones"]');
await pause(300);
await press('.btn:has-text("Soplar")'); // Do: al aire
await pause(300);
for (const x of [1, 2, 3]) await press(`.piston[data-piston="${x}"]`);
await press('.btn:has-text("Soplar")'); // Do#: 123
await pause(400);
await snap('partitura-pistones');
await press('.btn:has-text("Pasos")');
await press('[data-paso="oir"]');
await pause(6500);
await snap('partitura-sonando');
await press('.barra-sup .btn-redondo');
await pause(300);
await press('[data-carpeta="christus-vincit"]');
await pause(600);
await press('[data-pieza="christus-vincit"]');
await pause(600);
await snap('christus');
await press('.barra-sup .btn-redondo');
await pause(300);
await press('.barra-sup .btn-redondo');
await page.waitForSelector('.inicio');

// Ritmo
await press('.atajo:has-text("Ritmo")');
await pause(400);
await snap('ritmo-lista');
await press('[data-ritmo="r1"]');
await pause(500);
await snap('ritmo-nivel');
await press('.barra-sup .btn-redondo');
await pause(300);
await press('.barra-sup .btn-redondo');
await page.waitForSelector('.inicio');

// Toco libre (micrófono falso de Chrome: un pitido)
await press('.atajo:has-text("Toco libre")');
await pause(1800);
await snap('toco-libre');
await press('.barra-sup .btn-redondo');
await page.waitForSelector('.inicio');

// Mis ajustes y Zona del tutor (código del tutor de la familia de pruebas, solo en local)
await press('.barra-sup .btn-redondo[aria-label="Mis ajustes"]');
await page.waitForSelector('.mis-ajustes section');
await pause(300);
await snap('mis-ajustes');
await press('.btn:has-text("Abrir la Zona del tutor")');
await page.waitForSelector('.teclado-num');
await snap('codigo-tutor');
{
  const pin = process.env.TUTOR_PIN ?? '4321';
  const create = await page.locator('.teclado-num h2:has-text("Elige")').count();
  for (let round = 0; round < (create ? 2 : 1); round++) {
    for (const d of pin) await press(`.teclado-num .tecla-num[aria-label="${d}"]`);
    await press('.teclado-num .tecla-num[aria-label="Aceptar"]');
    await pause(400);
  }
}
await page.waitForSelector('.mayores section', { timeout: 6000 });
await pause(500);
await snap('mayores');
await page.screenshot({ path: `${out}/${String(++shot).padStart(2, '0')}-mayores-entera.png`, fullPage: false });
// Arrastrar con el dedo sobre las fichas debe desplazar la pantalla y no pulsarlas.
{
  const cdp = await ctx.newCDPSession(page);
  const box = await page.locator('.nota-chip').first().boundingBox();
  const before = await page.locator('.mayores').evaluate((el) => el.scrollTop);
  const selBefore = await page.locator('.nota-chip.sel').count();
  await cdp.send('Input.synthesizeScrollGesture', { x: box.x + 20, y: box.y + 20, yDistance: -300, gestureSourceType: 'touch', speed: 800 });
  await pause(400);
  const after = await page.locator('.mayores').evaluate((el) => el.scrollTop);
  console.log('desplazamiento con el dedo en mayores:', before, '→', after, '| fichas marcadas sin querer:', (await page.locator('.nota-chip.sel').count()) - selBefore);
  if (after <= before) problems.push('la zona de mayores no se desplaza con el dedo');
  await page.locator('.mayores').evaluate((el) => el.scrollTo(0, 0));
}
await press('.nota-chip');
await press('.btn:has-text("+ Cromática subiendo")');
await pause(900);
await page.fill('.mayores input.campo >> nth=0', 'Escala cromática en blancas');
await page.selectOption('.mayores select', 'cromatica-a');
await press('.btn:has-text("Guardar deberes")');
await pause(700);
await page.locator('.mayores').evaluate((el) => el.scrollTo(0, 420));
await pause(200);
await snap('mayores-deberes');
await page.locator('.mayores').evaluate((el) => el.scrollTo(0, 1200));
await pause(200);
await snap('mayores-tabla');
await press('.barra-sup .btn-redondo');
await page.waitForSelector('.inicio');
if (await page.evaluate(() => !!localStorage.getItem('trompeta.tutor'))) problems.push('al salir de la zona en la tablet del alumno sigue el permiso de tutor');
await pause(700);
await snap('inicio-con-deberes');

// Vertical
await page.setViewportSize({ width: 820, height: 1180 });
await pause(400);
await snap('inicio-vertical');
await press('.lado .btn');
await pause(900);
await snap('pregunta-vertical');

console.log('problemas:', problems.length ? problems : 'ninguno');
await browser.close();
