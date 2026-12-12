// Ayudas mínimas para crear elementos sin framework.
type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | ((ev: Event) => void) | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, '').toLowerCase(), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...children: Node[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

export function clear(el: Element): void {
  while (el.firstChild) el.firstChild.remove();
}

const SCROLLERS = '.mayores, .lista-scroll, .inicio .centro';

/** Respuesta inmediata al dedo: pointerdown en vez de click (sin los 300 ms ni dobles toques). */
export function tap(el: HTMLElement, fn: (ev: PointerEvent) => void): void {
  // Dentro de una zona que se desplaza con el dedo no se puede actuar al apoyarlo: el mismo gesto
  // que arrastra la pantalla pulsaría el botón. Ahí se espera al toque completo.
  const scrolls = () => !!el.closest(SCROLLERS);
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || scrolls()) return;
    ev.preventDefault();
    fn(ev);
  });
  // Teclado y lectores de pantalla.
  el.addEventListener('click', (ev) => {
    if (scrolls() || (ev as PointerEvent).pointerType === '' || ev.detail === 0) fn(ev as PointerEvent);
  });
}

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
