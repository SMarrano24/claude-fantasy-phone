/* Toasts: ONE polite live region (#toasts, in index.html) for every passing message on the page.
   toast(text, {level, ms}) shows it for 2.6 to 9 s by length (65 ms a character, as v3), pauses while the pointer or focus
   is on it, and a click puts it away. Nothing inside a toast is focusable (the live region reads only the words). The newest one survives a reload (sessionStorage cf-toast, v3's carry) when carry is true. */
import { h } from './h.js';
import { icon } from './icons.js';

const CARRY = 'cf-toast';
const MAX = 3;

export function toastMs(text) {
  return Math.max(2600, Math.min(9000, String(text || '').length * 65));
}

function region() {
  let r = document.getElementById('toasts');
  if (!r) {
    r = h('div', { id: 'toasts', class: 'toasts', role: 'status', aria: { live: 'polite', atomic: 'false' } });
    document.body.appendChild(r);
  }
  return r;
}

export function toast(text, opts = {}) {
  if (!text) return null;
  const level = opts.level || 'info';
  const r = region();
  // the same words twice in a row: keep one (a double tap shouldn't stack two)
  const last = r.lastElementChild;
  if (last && last.dataset.text === String(text)) { last.__restart && last.__restart(); return last; }
  const el = h('div', { class: ['toast', 'lv-' + level], data: { text: String(text) } },
    icon(level === 'bad' ? 'error' : level === 'good' ? 'check' : level === 'warn' ? 'alert' : 'info'),
    h('span', { class: 'toast-t' }, String(text)));
  let timer = 0, left = opts.ms || toastMs(text), started = 0;
  const go = () => { started = Date.now(); clearTimeout(timer); timer = setTimeout(remove, left); };
  const hold = () => { clearTimeout(timer); left = Math.max(1500, left - (Date.now() - started)); };
  function remove() {
    clearTimeout(timer);
    el.remove();
  }
  el.__restart = () => { left = opts.ms || toastMs(text); go(); };
  el.addEventListener('pointerenter', hold);
  el.addEventListener('pointerleave', go);
  el.addEventListener('click', remove);  // a click puts it away (it also goes by itself; nothing in it needs the keyboard)
  r.appendChild(el);
  while (r.children.length > MAX) r.firstElementChild.remove();
  go();
  if (opts.carry) { try { sessionStorage.setItem(CARRY, JSON.stringify({ text: String(text), level, at: Date.now() })); } catch (e) { /* private mode */ } }
  return el;
}

/* Called once at boot: shows the toast carried over from before a reload (if under 30 s old). */
export function carried() {
  try {
    const t = JSON.parse(sessionStorage.getItem(CARRY) || 'null');
    sessionStorage.removeItem(CARRY);
    if (t && Date.now() - t.at < 30000) toast(t.text, { level: t.level });
  } catch (e) { /* nothing carried */ }
}
