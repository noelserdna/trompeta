// Tras `vite build`: escribe dist/sw.js con la lista de ficheros a guardar para usar la app sin conexión.
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

const dist = join(import.meta.dirname, '..', 'dist');
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
};
walk(dist);
const skip = /(^|\/)(sw\.js|prueba\.html|lab\.html|\.DS_Store)$|\.map$/;
const hash = createHash('sha256');
const list = files
  .map((p) => {
    hash.update(readFileSync(p));
    return '/' + relative(dist, p).split('\\').join('/');
  })
  .filter((u) => !skip.test(u) && !/prueba|lab/.test(u) && !/^\/gato\/(.+\.[a-z]+|naranja\/.+-.+)\.webp$/.test(u))
  .map((u) => (u === '/index.html' ? '/' : u))
  .sort(); // los instrumentos de colores y los disfraces del gato naranja se guardan al usarlos
const version = hash.digest('hex').slice(0, 12);

const sw = `// Generado por scripts/sw.mjs. No editar.
const CACHE = 'trompeta-${version}';
// Lo que se guarda al usarlo (disfraces, instrumentos de colores, música): en una caché que no se
// borra con cada versión, para que sin conexión el gato siga vestido tras una actualización.
const EXTRA = 'trompeta-extra';
const keep = (path) => /^\/(gato|audio|arte)\//.test(path);
const FILES = ${JSON.stringify(list)};

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(async (keys) => {
      const old = keys.filter((k) => k.startsWith('trompeta-') && k !== CACHE && k !== EXTRA);
      // Lo que se guardó al usarlo en versiones anteriores pasa a la caché que no se borra.
      const extra = await caches.open(EXTRA);
      const current = await caches.open(CACHE);
      for (const k of old) {
        const c = await caches.open(k);
        for (const req of await c.keys()) {
          const path = new URL(req.url).pathname;
          if (keep(path) && !(await current.match(path)) && !(await extra.match(path))) {
            const res = await c.match(req);
            if (res) await extra.put(path, res);
          }
        }
        await caches.delete(k);
      }
    }).then(() => self.clients.claim()),
  );
});

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('lento')), ms));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/prueba')) return;
  if (req.mode === 'navigate') {
    // La página: primero la red (para recibir versiones nuevas), con 3 s de paciencia; si no, la guardada.
    e.respondWith(
      Promise.race([fetch(req), timeout(3000)])
        .then((res) => (res.ok ? res : Promise.reject(new Error('mal'))))
        .catch(() => caches.match('/', { cacheName: CACHE }).then((r) => r || fetch(req))),
    );
    return;
  }
  // Lo demás (código con nombre único, sonidos, dibujos): primero lo guardado. Las muestras de audio
  // se piden por trozos en Safari; se responde siempre con el fichero entero guardado.
  e.respondWith(
    caches.match(url.pathname, { cacheName: CACHE, ignoreSearch: true }).then((hit) => hit || caches.match(url.pathname, { cacheName: EXTRA, ignoreSearch: true })).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.status === 200) {
            const copy = res.clone();
            caches.open(keep(url.pathname) ? EXTRA : CACHE).then((c) => c.put(url.pathname, copy));
          }
          return res;
        }),
    ),
  );
});
`;
writeFileSync(join(dist, 'sw.js'), sw);
console.log(`sw.js: ${list.length} ficheros, versión ${version}`);
