// Jugar con el gato: se mueve el juguete con el dedo (o se lanza) y el gato lo acecha, corre detrás y
// lo atrapa. Sin puntos, sin tiempo y sin perder: al cabo de un rato al gato le entra sueño y ya está.
import { music } from '../audio/musica';
import { h } from '../ui/dom';
import { art, button, cat, catSrc, screen, show, topBar, type Pose } from '../ui/common';
import { loadCat, meow, purr, sfx } from '../audio/player';
import { say } from '../speech';

export interface Toy {
  id: string;
  icon: string; // vacío: la lucecita, que se dibuja con CSS
  name: string;
  price: number;
  /** rueda: se lanza y bota · corre: se escapa solo · vuela: revolotea · cae: baja planeando · luz: va donde se toca */
  moves: 'rueda' | 'corre' | 'vuela' | 'cae' | 'luz';
  hint: string;
}
export const TOYS: Toy[] = [
  { id: 'ovillo', icon: '🧶', name: 'Ovillo', price: 0, moves: 'rueda', hint: 'Lánzalo con el dedo.' },
  { id: 'pelota', icon: '🎾', name: 'Pelota', price: 20, moves: 'rueda', hint: 'Lánzala: bota en las paredes.' },
  { id: 'pluma', icon: '🪶', name: 'Pluma', price: 25, moves: 'cae', hint: 'Muévela y suéltala.' },
  { id: 'raton', icon: '🐁', name: 'Ratoncito', price: 30, moves: 'corre', hint: 'Suéltalo y se escapa.' },
  { id: 'mariposa', icon: '🦋', name: 'Mariposa', price: 35, moves: 'vuela', hint: 'Vuela sola. Guíala con el dedo.' },
  { id: 'luz', icon: '', name: 'Lucecita', price: 40, moves: 'luz', hint: 'Mueve el dedo y la seguirá.' },
];
export const toyPic = (t: Toy): HTMLElement => (t.id === 'luz' ? h('span', { class: 'icono lucecita' }) : art(t.id));

type Phase = 'acecha' | 'corre' | 'atrapa';
const SLEEPY_MS = 3 * 60_000;

export function jugar(toy: Toy, back: () => void, sleep: () => void): void {
  const toyEl = h('div', { class: 'juguete' }, toyPic(toy));
  const pics = Object.fromEntries((['acecha', 'corre', 'atrapa'] as Pose[]).map((p) => [p, h('img', { src: catSrc(p), alt: '', draggable: 'false' })])) as Record<Phase, HTMLImageElement>;
  const body = h('div', { class: 'cazador' }, pics.acecha, pics.corre, pics.atrapa);
  const hint = h('div', { class: 'pista' }, toy.hint);
  const field = h('div', { class: 'alfombra' }, hint, body, toyEl);

  let W = 0;
  let H = 0;
  let size = 0; // ancho del gato
  const t = { x: 0, y: 0, vx: 0, vy: 0, turn: 0, left: 0 };
  const c = { x: 0, y: 0, v: 0, dir: 1 };
  let phase: Phase = 'acecha';
  let since = 0; // ms en la fase actual
  let patience = 600;
  let held = false;
  let caught = 0;
  let clock = 0;
  let frame = 0;

  const measure = () => {
    W = field.clientWidth;
    H = field.clientHeight;
    size = Math.min(270, W * 0.3, H * 0.5);
    body.style.width = body.style.height = `${size}px`;
  };
  const go = (p: Phase) => {
    phase = p;
    since = 0;
    for (const [k, img] of Object.entries(pics)) img.classList.toggle('ver', k === p);
    body.dataset.fase = p;
  };
  const limit = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const hearts = () => {
    for (let i = 0; i < 4; i++) {
      const el = h('span', { class: 'corazon' }, '💚');
      el.style.left = `${c.x + (Math.random() - 0.5) * size * 0.6}px`;
      el.style.top = `${c.y - size * (0.35 + Math.random() * 0.3)}px`;
      field.append(el);
      setTimeout(() => el.remove(), 1300);
    }
  };

  // ───────── El juguete ─────────
  function moveToy(dt: number): void {
    if (held || phase === 'atrapa') return;
    const m = 34;
    if (toy.moves === 'rueda') {
      const slow = Math.exp(-dt * 0.9);
      t.vx *= slow;
      t.vy *= slow;
    } else if (toy.moves === 'corre') {
      // Carreras cortas con paradas, y siempre lejos del gato.
      t.left -= dt;
      if (t.left <= 0) {
        const run = Math.hypot(t.vx, t.vy) < 20;
        const a = Math.atan2(t.y - c.y, t.x - c.x) + (Math.random() - 0.5) * 2.2;
        const v = run ? 330 + Math.random() * 160 : 0;
        t.vx = Math.cos(a) * v;
        t.vy = Math.sin(a) * v;
        t.left = run ? 0.6 + Math.random() * 0.8 : 0.4 + Math.random() * 0.7;
      }
    } else if (toy.moves === 'vuela') {
      t.left -= dt;
      if (t.left <= 0) {
        t.left = 0.5 + Math.random() * 0.8;
        const a = Math.atan2(H * 0.45 - t.y, W / 2 - t.x) + (Math.random() - 0.5) * 3.4;
        const v = 130 + Math.random() * 190;
        t.vx = Math.cos(a) * v;
        t.vy = Math.sin(a) * v;
      }
      t.y += Math.sin(clock / 90) * 1.6;
    } else if (toy.moves === 'cae') {
      t.vx = t.vx * Math.exp(-dt * 1.6) + (t.y < H - 80 ? Math.cos(clock / 420) * 260 * dt : 0);
      t.vy += (75 - t.vy) * Math.min(1, dt * 2.4);
      if (t.y >= H - 60) t.vx = t.vy = 0;
    } else t.vx = t.vy = 0;
    t.x += t.vx * dt;
    t.y += t.vy * dt;
    if (t.x < m || t.x > W - m) t.vx *= -0.8;
    if (t.y < m || t.y > H - m) t.vy *= -0.8;
    t.x = limit(t.x, m, W - m);
    t.y = limit(t.y, m, H - m);
    if (toy.moves === 'rueda') t.turn += (t.vx * dt) / 0.6;
  }

  // ───────── El gato ─────────
  function moveCat(dt: number): void {
    const dx = t.x - c.x;
    const dy = t.y - c.y;
    const reach = size * 0.36; // las patas de delante van por delante del centro
    if (phase !== 'atrapa' && Math.abs(dx) > 14) c.dir = dx > 0 ? 1 : -1;
    const tx = t.x - c.dir * reach;
    const ty = t.y + size * 0.04;
    const far = Math.hypot(tx - c.x, ty - c.y);
    if (phase === 'acecha') {
      c.v = 0;
      if (since > patience && far > size * 0.12) go('corre');
      else if (since > patience) trap();
    } else if (phase === 'corre') {
      // Acelera poco a poco y frena al llegar: corre, pero se le puede esquivar.
      const top = Math.min(W * 0.62, 620);
      c.v = Math.min(top, c.v + top * 1.5 * dt);
      const step = Math.min(far, c.v * dt);
      if (far > 0.5) {
        c.x += ((tx - c.x) / far) * step;
        c.y += ((ty - c.y) / far) * step;
      }
      if (Math.hypot(dx, dy) < reach + 26 && far < size * 0.14) trap();
      else if (since > 2600) {
        // Si no lo alcanza, se para a acechar y vuelve a intentarlo.
        patience = 500;
        go('acecha');
      }
    } else {
      t.x = c.x + c.dir * size * 0.4;
      t.y = c.y + size * 0.02;
      if (since > 1400) release();
    }
    c.x = limit(c.x, size * 0.3, W - size * 0.3);
    c.y = limit(c.y, size * 0.3, H - size * 0.2);
  }
  function trap(): void {
    go('atrapa');
    held = false;
    caught++;
    field.dataset.capturas = String(caught);
    hint.classList.add('fuera');
    hearts();
    if (toy.id === 'pelota') sfx('pelota', 0.7);
    else if (toy.id === 'raton') sfx('cascabel', 0.7);
    // Unas veces maúlla de contento y otras ronronea.
    if (caught % 2) meow(2500);
    else purr();
  }
  function release(): void {
    // Lo suelta él mismo de un toque, para que el juego siga aunque nadie lo mueva.
    const away = t.x > W * 0.75 ? -1 : t.x < W * 0.25 ? 1 : c.dir;
    t.vx = away * (320 + Math.random() * 220);
    t.vy = (Math.random() - 0.6) * 420;
    t.left = 0.7;
    if (toy.moves === 'luz') {
      t.x = limit(t.x + away * W * 0.35, 60, W - 60);
      t.y = limit(H * (0.2 + Math.random() * 0.6), 60, H - 60);
    }
    patience = 500 + Math.random() * 600;
    go('acecha');
  }

  function paint(): void {
    const hop = phase === 'corre' ? Math.abs(Math.sin(clock / 95)) * size * 0.07 : 0;
    const tilt = phase === 'corre' ? Math.sin(clock / 95) * 4 : phase === 'acecha' ? Math.sin(clock / 70) * 1.3 : 0;
    body.style.transform = `translate(${c.x - size / 2}px, ${c.y - size * 0.72 - hop}px) scaleX(${c.dir}) rotate(${tilt}deg)`;
    const flip = toy.moves === 'corre' && t.vx > 5 ? -1 : 1;
    const flap = toy.moves === 'vuela' && phase !== 'atrapa' ? 0.55 + Math.abs(Math.sin(clock / 80)) * 0.45 : 1;
    const sway = toy.moves === 'cae' ? Math.cos(clock / 420) * 22 : t.turn;
    toyEl.style.transform = `translate(${t.x}px, ${t.y}px) translate(-50%, -50%) rotate(${sway}deg) scaleX(${flip * flap})`;
  }

  let prev = performance.now();
  function tick(now: number): void {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    clock += dt * 1000;
    since += dt * 1000;
    if (!W || field.clientWidth !== W || field.clientHeight !== H) measure();
    moveToy(dt);
    moveCat(dt);
    paint();
    if (clock > SLEEPY_MS && phase !== 'corre' && !held) return nap();
    frame = requestAnimationFrame(tick);
  }
  function nap(): void {
    field.replaceChildren(h('div', { class: 'siesta' }, cat('duerme', 300), h('div', { class: 'bocadillo' }, '¡Uaaah! Qué sueño…', h('small', {}, 'Hemos jugado mucho. Ahora, una siesta.')), button('💚 Acariciarlo', sleep)));
    say('¡Qué sueño! Hemos jugado mucho.');
  }

  // ───────── El dedo ─────────
  let finger = -1;
  let trail: { x: number; y: number; at: number }[] = [];
  const follow = (ev: PointerEvent) => {
    const r = field.getBoundingClientRect();
    t.x = limit(ev.clientX - r.left, 20, W - 20);
    t.y = limit(ev.clientY - r.top, 20, H - 20);
    trail.push({ x: t.x, y: t.y, at: performance.now() });
    trail = trail.filter((p) => performance.now() - p.at < 110);
  };
  field.addEventListener('pointerdown', (ev) => {
    if (finger !== -1 || clock > SLEEPY_MS) return;
    ev.preventDefault();
    finger = ev.pointerId;
    field.setPointerCapture(finger);
    held = true;
    trail = [];
    t.vx = t.vy = 0;
    if (phase === 'atrapa') {
      patience = 250;
      go('acecha');
    }
    follow(ev);
  });
  field.addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== finger) return;
    // Si el gato lo acaba de atrapar, el dedo tiene que volver a cogerlo.
    if (held) follow(ev);
  });
  const drop = (ev: PointerEvent) => {
    if (ev.pointerId !== finger) return;
    finger = -1;
    if (!held) return;
    held = false;
    const a = trail[0];
    const b = trail[trail.length - 1];
    if (a && b && b.at - a.at > 15) {
      const k = 1000 / (b.at - a.at);
      t.vx = limit((b.x - a.x) * k, -1300, 1300);
      t.vy = limit((b.y - a.y) * k, -1300, 1300);
    }
    t.left = 0.5;
  };
  field.addEventListener('pointerup', drop);
  field.addEventListener('pointercancel', drop);

  show(screen(topBar(`Jugar: ${toy.name}`, back), field), () => cancelAnimationFrame(frame));
  music('gato');
  measure();
  Object.assign(c, { x: W * 0.25, y: H * 0.7 });
  Object.assign(t, { x: W * 0.7, y: H * 0.45 });
  void loadCat();
  go('acecha');
  patience = 1200;
  paint();
  frame = requestAnimationFrame(tick);
}
