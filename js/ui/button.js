/* Buttons. Every button that waits on something shows it at once and says what really happened:
     idle -> busy (spinner + wait words, can't be pressed again) -> done (stays done: one press = one action)
                                                                -> failed ("Try again", the reason in a toast and on hover)
   - It keeps its width while the words change (no jumping layout).
   - It stays focusable the whole time (aria-disabled, never `disabled`, so the keyboard user doesn't lose their place).
   - group: every button with the same data-group (e.g. all copies of one idea's Yes button, and its No) is held while
     one of them works and is finished when it's done (v3's "every copy of the idea disabled at once").
   - quiet: no toast when it worked (the page shows it). Why something failed is always said.
   An action's result is {ok, message?, done_text?, cancelled?, pending?}; a thrown error counts as {ok:false, message}.
   pending: it's still at work (the answer comes with a newer view), so the button keeps its waiting words. */
import { h } from './h.js';
import { icon } from './icons.js';
import { toast } from './toast.js';
import { live } from './morph.js';

export function button(o = {}) {
  const iconOnly = !!o.iconOnly;
  if (iconOnly && !o.label) throw new Error('an icon-only button needs a label');
  const b = h('button', {
    type: o.type || 'button',
    id: o.id, key: o.key, title: o.title || (iconOnly ? o.label : null),
    class: ['btn', 'btn-' + (o.kind || 'ghost'), o.size && 'btn-' + o.size, iconOnly && 'btn-icon', o.class],
    aria: { label: iconOnly ? o.label : o.ariaLabel, describedby: o.describedBy, pressed: o.pressed, expanded: o.expanded,
      controls: o.controls, current: o.current, haspopup: o.haspopup },
    data: Object.assign({ group: o.group, state: o.state }, o.data || {}),
    onclick: o.onClick ? (async e => {
      const el = e.currentTarget;
      if (isBlocked(el) || el.__asking) { e.preventDefault(); return; }
      if (o.run === false) return o.onClick(e, el);
      if (o.before) {  // e.g. the confirm box: asked BEFORE the button shows it's working
        el.__asking = true;
        let go = false;
        try { go = await o.before(e, el); } finally { el.__asking = false; }
        if (!go) return;
      }
      return run(el, () => o.onClick(e, el), o);
    }) : null,
  }, o.icon ? icon(o.icon) : null, iconOnly ? null : h('span', { class: 'btn-t' }, o.label));
  if (o.disabled) setBlocked(b, true);
  if (o.state === 'done') { setBlocked(b, true); }
  return b;
}

export const iconButton = o => button(Object.assign({ kind: 'quiet' }, o, { iconOnly: true }));

export function isBlocked(b) {
  return b.getAttribute('aria-disabled') === 'true' || b.dataset.state === 'busy';
}

export function setBlocked(b, on) {
  if (on) b.setAttribute('aria-disabled', 'true');
  else b.removeAttribute('aria-disabled');
}

function words(b, text, ico) {
  const t = b.querySelector('.btn-t');
  if (t && text) t.textContent = text;
  else if (!t && text && b.classList.contains('btn-icon')) b.setAttribute('aria-label', text);
  const old = b.querySelector(':scope > .ico');
  if (ico) {
    const n = icon(ico, { class: ico === 'spinner' ? 'spin' : '' });
    if (old) old.replaceWith(n); else b.prepend(n);
  }
}

function remember(b) {
  if (b.__orig) return;
  const t = b.querySelector('.btn-t'), ic = b.querySelector(':scope > .ico');
  b.__orig = { text: t ? t.textContent : null, label: b.getAttribute('aria-label'), icon: ic ? ic.cloneNode(true) : null,
    title: b.getAttribute('title') };
}

export function setState(b, state, text) {
  b = live(b);
  remember(b);
  const o = b.__orig;
  b.dataset.state = state;
  if (state === 'idle') {
    delete b.dataset.state;
    const t = b.querySelector('.btn-t');
    if (t && o.text != null) t.textContent = o.text;
    if (o.label) b.setAttribute('aria-label', o.label);
    const ic = b.querySelector(':scope > .ico');
    if (ic && o.icon) ic.replaceWith(o.icon.cloneNode(true)); else if (ic && !o.icon) ic.remove();
    if (o.title) b.setAttribute('title', o.title); else b.removeAttribute('title');
    setBlocked(b, false);
    b.style.minWidth = '';
    b.removeAttribute('aria-busy');
    return b;
  }
  if (state === 'busy') { words(b, text || 'Working…', 'spinner'); b.setAttribute('aria-busy', 'true'); }
  else b.removeAttribute('aria-busy');
  if (state === 'done') { words(b, text || 'Done', 'check'); setBlocked(b, true); }
  if (state === 'failed') { words(b, text || 'Try again', 'refresh'); setBlocked(b, false); }
  return b;
}

function groupOf(b) {
  const g = b.dataset.group;
  return g ? [...document.querySelectorAll('[data-group]')].filter(x => x !== b && x.dataset.group === g) : [];
}

function normal(res) {
  if (res === undefined || res === null || res === true) return { ok: true };
  if (res === false) return { ok: false };
  if (typeof res === 'string') return { ok: true, message: res };
  return res;
}

/* Runs fn() with this button showing the work. Returns the result (never throws). */
export async function run(b, fn, o = {}) {
  b = live(b);
  if (isBlocked(b)) return null;
  remember(b);
  const w = b.getBoundingClientRect ? b.getBoundingClientRect().width : 0;
  if (w) b.style.minWidth = Math.ceil(w) + 'px';
  setState(b, 'busy', o.waitText);
  const others = groupOf(b);
  others.forEach(x => setBlocked(x, true));
  let res;
  try { res = normal(await fn()); } catch (e) { res = { ok: false, message: (e && e.message) || '' }; }
  b = live(b);
  if (res.cancelled) {
    setState(b, 'idle');
    others.forEach(x => setBlocked(x, false));
  } else if (res.ok === false) {
    const why = res.message || o.failMessage || 'That didn’t work. Nothing changed.';
    setState(b, 'failed', o.failText || 'Try again');
    b.setAttribute('title', why);
    others.forEach(x => setBlocked(x, false));
    toast(why, { level: 'bad' });
  } else {
    if (o.once === false) {
      setState(b, 'done', res.done_text || o.doneText || 'Done');
      setTimeout(() => setState(b, 'idle'), 2500);
    } else {
      setState(b, 'done', res.done_text || (res.pending && (o.waitText || 'Working…')) || o.doneText || 'Done');
      others.forEach(x => { setBlocked(x, true); x.dataset.state = x.dataset.state || 'held'; });
    }
    if (res.message && !o.quiet) toast(res.message, { level: res.level || (res.pending ? 'info' : 'good') });
  }
  return res;
}

/* A link that looks like a button. External links say so (icon + words for screen readers). */
export function linkButton(o = {}) {
  const ext = /^https?:/i.test(o.href || '') && !o.internal;
  return h('a', {
    href: o.href, class: ['btn', 'btn-' + (o.kind || 'ghost'), o.size && 'btn-' + o.size, o.class], key: o.key,
    target: ext ? '_blank' : null, rel: ext ? 'noopener noreferrer' : null, onclick: o.onClick,
  }, o.icon ? icon(o.icon) : null, h('span', { class: 'btn-t' }, o.label),
  ext ? icon('external', { class: 'ico-ext' }) : null, ext ? h('span', { class: 'sr' }, ' (opens outside the app)') : null);
}
