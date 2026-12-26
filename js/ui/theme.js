/* Light, dark or follow the system. The choice lives in localStorage cf-theme and on <html data-theme>.
   theme-boot.js applies it before first paint; themePicker() is the Settings control. reducedMotion() tells JS
   animations to skip themselves (CSS durations already drop to 0 in tokens.css). */
import { h } from './h.js';
import { icon } from './icons.js';
import { segmented } from './tabs.js';

const KEY = 'cf-theme';

export function getTheme() {
  try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : 'system'; } catch (e) { return 'system'; }
}

export function setTheme(t) {
  const d = document.documentElement;
  if (t === 'light' || t === 'dark') d.setAttribute('data-theme', t); else d.removeAttribute('data-theme');
  try { if (t === 'light' || t === 'dark') localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ }
  syncThemeColor();
  return { ok: true };
}

/* <meta name="theme-color"> follows the page's own background token (the phone's status bar). */
export function syncThemeColor() {
  const c = getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim();
  const m = document.querySelector('meta[name="theme-color"]');
  if (m && c) m.setAttribute('content', c);
}

export function watchTheme() {
  syncThemeColor();
  if (window.matchMedia) {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(() => syncThemeColor());
  }
}

export const reducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

export function themePicker() {
  return segmented({
    id: 'theme-pick', label: 'Appearance', value: getTheme(),
    options: [
      { value: 'system', label: 'Automatic', icon: icon('monitor'), hint: 'Follows your Mac or iPhone' },
      { value: 'light', label: 'Light', icon: icon('sun') },
      { value: 'dark', label: 'Dark', icon: icon('moon') },
    ],
    onChange: v => setTheme(v),
  });
}

export const themeNote = () => h('p', { class: 'hint' }, 'Automatic follows your Mac or iPhone. This choice is kept on this device only.');
