/* Two touch gestures, the extra way to do what a button already does (the Check button in the top bar, the league chips):
     pull down at the top of the page    look for news now
     swipe left or right                 the next or previous league (no wrap-around, like v3's phone)
   Only touches start them; a mouse or trackpad never does. They leave alone: scrolling (a move is judged once, by its
   first 10 px, and stays what it was), anything in a sheet or a text box, strips that scroll sideways, the left and right
   edges (iOS's own back swipe), two fingers, and a zoomed-in page. The listeners are passive: they can't hold up a scroll.
   With "reduce motion" on, the pull's pill stays in one place and only its words change.

   watchGestures({on() -> bool, leagues() -> {order: [keys], at: key} | null, league(key), check() -> Promise}) */
import { h } from './h.js';
import { icon } from './icons.js';

export const EDGE = 32, LOCK = 10, PULL = 120, SWIPE = 70, SLANT = 45, QUICK = 600;

const OFF = 'input, textarea, select, [contenteditable], [role=slider], #layer, #toasts, #lock';

/* Which way a move goes, once it's far enough to tell: 'v' | 'h' | '' */
export const wayOf = (dx, dy) => (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK ? '' : Math.abs(dx) > Math.abs(dy) ? 'h' : 'v');
export const isSwipe = (dx, dy, ms) => Math.abs(dx) >= SWIPE && Math.abs(dy) <= SLANT && ms <= QUICK;
/* The league a swipe goes to, or null at either end. Left (dx < 0) is the next one. */
export function swipeTo(order, at, dx) {
  const i = (order || []).indexOf(at);
  if (i < 0) return null;
  const j = i + (dx < 0 ? 1 : -1);
  return j >= 0 && j < order.length ? order[j] : null;
}

/* What's under the finger: can it start a pull, can it start a swipe? */
export function underFinger(el, style = e => getComputedStyle(e)) {
  let pull = true, swipe = true;
  for (let e = el; e && e.nodeType === 1 && e !== document.body && e !== document.documentElement; e = e.parentElement) {
    if (pull && e.scrollTop > 0) pull = false;  // a box scrolled down inside the page: pulling scrolls that
    if (swipe && e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(style(e).overflowX)) swipe = false;
  }
  return { pull, swipe };
}

export function watchGestures(o, root = document) {
  let g = null, checking = false, pill = null;
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function draw(dy, words, spin) {
    if (!pill) {
      pill = h('div', { class: 'pull', aria: { hidden: 'true' }, style: { position: 'fixed', zIndex: '30', left: '50%', top: 'calc(env(safe-area-inset-top) + 3.75rem)',
        display: 'flex', alignItems: 'center', gap: '.5rem', padding: '.5rem 1rem', borderRadius: 'var(--radius-pill)', pointerEvents: 'none', whiteSpace: 'nowrap', width: 'max-content',
        background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--line-strong)', boxShadow: 'var(--shadow-2)',
        fontSize: 'var(--fs-2)', fontWeight: 'var(--fw-semibold)' } });
      document.body.appendChild(pill);
    }
    const t = words + (spin ? '+' : '');
    if (pill.__t !== t) { pill.__t = t; pill.replaceChildren(icon(spin ? 'spinner' : 'refresh', { class: spin ? 'spin' : '' }), h('span', {}, words)); }
    const y = calm() ? 0 : Math.min(dy * 0.5, 60) - 40;
    pill.style.transform = `translate(-50%, ${y}px)`;
    pill.style.opacity = calm() ? '1' : String(Math.min(1, dy / 60));
  }
  function drop() { if (pill) { pill.remove(); pill = null; } }

  root.addEventListener('touchstart', e => {
    if (g) { g = null; if (!checking) drop(); return; }  // a second finger: not ours
    if (e.touches.length !== 1 || !o.on()) return;
    const t = e.touches[0], el = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    if (!el || el.closest(OFF)) return;
    const zoom = window.visualViewport ? window.visualViewport.scale : 1;
    if (zoom > 1.01) return;
    const can = underFinger(el);
    const atEdge = t.clientX < EDGE || t.clientX > window.innerWidth - EDGE;
    g = { x: t.clientX, y: t.clientY, dx: 0, dy: 0, at: Date.now(), way: '', pull: can.pull && window.scrollY <= 0 && !checking, swipe: can.swipe && !atEdge };
  }, { passive: true });

  root.addEventListener('touchmove', e => {
    if (!g) return;
    if (e.touches.length !== 1) { g = null; if (!checking) drop(); return; }
    const t = e.touches[0];
    g.dx = t.clientX - g.x; g.dy = t.clientY - g.y;
    if (!g.way) {
      g.way = wayOf(g.dx, g.dy);
      if (!g.way) return;
      if (g.way === 'h' ? !g.swipe : !(g.pull && g.dy > 0)) { g = null; return; }  // a scroll, or nothing of ours
    }
    if (g.way !== 'v') return;
    if (window.scrollY > 0) { g = null; drop(); return; }  // the page is scrolling after all
    draw(Math.max(0, g.dy), g.dy > PULL ? 'Let go to check for news' : 'Pull to check for news');
  }, { passive: true });

  async function end(cancelled) {
    const was = g; g = null;
    if (!was || !was.way) return;
    const ok = !cancelled && o.on();
    if (was.way === 'h') {
      const sel = window.getSelection ? String(window.getSelection() || '') : '';
      if (!ok || sel || !isSwipe(was.dx, was.dy, Date.now() - was.at)) return;
      const l = o.leagues(), to = l ? swipeTo(l.order, l.at, was.dx) : null;
      if (to !== null) o.league(to);
      return;
    }
    if (!ok || was.dy <= PULL) { drop(); return; }
    checking = true;
    draw(PULL, 'Checking…', true);
    try { await o.check(); } finally { checking = false; drop(); }
  }
  root.addEventListener('touchend', () => end(false), { passive: true });
  root.addEventListener('touchcancel', () => end(true), { passive: true });
}
