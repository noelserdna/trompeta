// Captura de pantalla de una URL a tamaño de iPad: node scripts/captura.mjs URL salida.png [ancho] [alto] [full]
import { chromium } from 'playwright';
const [url, out, w = '1180', h = '820', full] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
page.on('console', (m) => m.type() === 'error' && console.log('consola:', m.text()));
page.on('pageerror', (e) => console.log('error:', e.message));
await page.goto(url, { waitUntil: 'networkidle' });
await page.screenshot({ path: out, fullPage: !!full });
await browser.close();
