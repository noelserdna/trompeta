// Comprueba en WebKit (el motor del iPad) que todo lo que se puede pulsar se nota al pulsarlo.
// Uso: node scripts/botones.mjs URL_BASE CODIGO [trompeta|bombardino] [sol|fa]
import { webkit } from 'playwright';

const [base, code, instrument = 'trompeta', clef = 'sol'] = process.argv.slice(2);
const browser = await webkit.launch();
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('error: ' + e.message));
const H = { 'x-familia': code, 'content-type': 'application/json' };
// Código del tutor de la familia de pruebas (solo en local): se crea si aún no hay.
const TUTOR_PIN = process.env.TUTOR_PIN ?? '4321';
const permit = async () => {
  let r = await fetch(`${base}/api/familia/tutor`, { method: 'POST', headers: H, body: JSON.stringify({ pin: TUTOR_PIN }) });
  if (r.status === 409) r = await fetch(`${base}/api/familia/pin`, { method: 'POST', headers: H, body: JSON.stringify({ nuevo: TUTOR_PIN }) });
  if (!r.ok) throw new Error(`sin permiso de tutor (${r.status}): pon TUTOR_PIN`);
  return (await r.json()).token;
};
const TUTOR = await permit();
const id = `prueba-botones-${Date.now()}`;
await ctx.request.post(`${base}/api/profiles`, { headers: H, data: { id, nick: 'PruebaBotones', avatar: 'luna', instrument, clef } });
let checked = 0;

/** Cada botón de la pantalla, con y sin el estado pulsado: tiene que verse distinto. */
async function check(name) {
  await page.waitForTimeout(450);
  const { n, dull } = await page.evaluate(() => {
    const look = (el) => {
      const s = getComputedStyle(el);
      return [s.transform, s.filter, s.backgroundColor, s.boxShadow].join('|');
    };
    const style = document.createElement('style');
    style.textContent = '* { transition: none !important; animation: none !important; }';
    document.head.append(style);
    const buttons = [...document.querySelectorAll('#app button')].filter((b) => b.offsetParent);
    const dull = buttons.filter((b) => {
      if (b.matches('.comida')) return false; // se coge y se arrastra
      if (!b.classList.contains('tocable-ui')) return true;
      const before = look(b);
      b.classList.add('pulsado');
      const after = look(b);
      b.classList.remove('pulsado');
      return before === after;
    }).map((b) => b.innerText.replace(/\n/g, ' ') || b.className);
    style.remove();
    return { n: buttons.length, dull };
  });
  checked += n;
  if (dull.length) problems.push(`${name}: no se nota al pulsar → ${dull.join(', ')}`);
}
const home = async () => {
  while (!(await page.locator('.inicio').count())) {
    await page.locator('.barra-sup .btn-redondo').first().click();
    await page.waitForTimeout(300);
  }
};

await page.goto(`${base}/#k=${code}`);
await page.evaluate(() => localStorage.setItem('trompeta.sonido', 'fichero'));
await page.reload();
await page.waitForSelector('.perfil');
await check('perfiles');
await page.locator('.perfil:has-text("Nuevo")').click();
await check('cuenta nueva');
await page.fill('input.campo', 'Nadie');
await page.locator('.btn:has-text("¡Vamos!")').click();
await page.waitForSelector('[data-inst]');
await check('instrumento');
await page.locator('[data-inst="bombardino"]').click();
await page.waitForSelector('[data-gato]');
await check('color del gato');
for (let i = 0; i < 2; i++) await page.locator('.btn:has-text("Volver")').click();
await page.locator('.btn:has-text("Volver")').click();
await page.waitForSelector('.perfil:has-text("PruebaBotones")');
await page.locator('.perfil:has-text("PruebaBotones")').click();
await page.waitForSelector('.inicio');
await check('inicio');
{
  const b = await page.locator('.atajo').first().boundingBox();
  await page.mouse.move(b.x + 30, b.y + 30);
  await page.mouse.down();
  if (!(await page.locator('.atajo.pulsado').count())) problems.push('el atajo no se hunde con el dedo encima');
  await page.mouse.move(b.x + 30, b.y + 90, { steps: 4 });
  if (await page.locator('.atajo.pulsado').count()) problems.push('el atajo sigue hundido al deslizar');
  await page.mouse.move(b.x + 30, b.y + 400);
  await page.mouse.up();
}
await page.locator('.nivel.cerrado').first().click();
if (!(await page.locator('.aviso').count())) problems.push('el candado no explica nada');
for (const [label, name] of [['Mi gato', 'gato'], ['Mi cuaderno', 'cuaderno'], ['Ritmo', 'ritmo']]) {
  await page.locator(`.atajo:has-text("${label}")`).click();
  await check(name);
  if (name === 'gato') {
    for (const t of ['Juguetes', 'Disfraces', instrument === 'bombardino' ? 'Bombardinos' : 'Trompetas']) {
      await page.locator(`.pestana:has-text("${t}")`).click();
      await check(`gato · ${t}`);
    }
  }
  if (name === 'cuaderno') {
    await page.locator('.pieza-card').first().click();
    await check('partitura');
    await page.locator('[data-paso="oir"]').click();
    await check('partitura · escucha');
  }
  if (name === 'ritmo') {
    await page.locator('[data-ritmo]').first().click();
    await check('ritmo · nivel');
  }
  await home();
}
await page.locator('.lado .btn').click();
await check('sesión');
await home();
await page.locator('[aria-label="Mis ajustes"]').click();
await page.waitForSelector('.mis-ajustes section');
await check('mis ajustes');
await page.locator('.btn:has-text("Ajustar el iPad")').click();
await page.waitForSelector('.ajustar');
await check('ajustar el iPad');
await home();
await page.locator('[aria-label="Mis ajustes"]').click();
await page.locator('.btn:has-text("Abrir la Zona del tutor")').click();
await page.waitForSelector('.teclado-num');
await check('código del tutor');
for (const d of TUTOR_PIN) await page.locator(`.teclado-num .tecla-num[aria-label="${d}"]`).click();
await page.locator('.teclado-num .tecla-num[aria-label="Aceptar"]').click();
await page.waitForSelector('.mayores section');
await check('zona del tutor');
await page.locator('.pestana-tutor:has-text("Familia")').click();
await page.waitForSelector('.enlace-familia');
await check('zona del tutor · familia');
await ctx.request.delete(`${base}/api/profiles/${id}`, { headers: { ...H, 'x-tutor': TUTOR } });
console.log(`${checked} botones revisados. Problemas:`, problems.length ? problems : 'ninguno');
await browser.close();
process.exit(problems.length ? 1 : 0);
