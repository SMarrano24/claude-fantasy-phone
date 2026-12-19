/* morph(live, next): make the element on screen look like a freshly rendered one WITHOUT replacing what stays the same.
   This is how the page shows new data in place (no reload): focus, caret, scroll, open <details>, typed text and a button
   in the middle of its work all survive.

   Matching: children are paired by data-key (h(…, {key})), then id, then position + tag. Rules:
   - A focused or typed-in field (data-dirty="1", set on the first `input` event) keeps its value and checked state.
   - <details> keep the open/closed state the owner chose.
   - A button that is busy, done or failed (data-state, see button.js) is kept as it is unless the new render gives it a
     state of its own.
   - data-keep on an element: the morph leaves it (and everything inside it) alone.
   - What is gone from the new render is taken out first, so what stays is never moved (moving an element drops its focus).
   - Event handlers set through h() (on…) move to the element that stays, so they see the new data.
   keepFocus(root), called before a morph, answers a function that puts the keyboard back afterwards if its place went.
   Handlers must find their element through the event (e.currentTarget), not a captured variable: the captured one may be
   the new copy that never reached the screen. live(el) answers the element that is really on screen. */

const BUSY = new Set(['busy', 'done', 'failed', 'held']);

export function live(el) {
  let e = el;
  while (e && e.__live && e.__live !== e) e = e.__live;
  return e;
}

/* Marks typed-in fields once per document (the morph then keeps their text). */
export function watchTyping(doc = document) {
  if (doc.__cfTyping) return;
  doc.__cfTyping = true;
  doc.addEventListener('input', e => {
    const t = e.target;
    if (t && t.matches && t.matches('input, textarea, select, [contenteditable]')) t.dataset.dirty = '1';
  }, true);
}

/* A form that was sent can forget what was typed (so the next render's empty value shows). */
export function clean(root) {
  for (const el of root.querySelectorAll('[data-dirty]')) delete el.dataset.dirty;
  if (root.dataset && root.dataset.dirty) delete root.dataset.dirty;
}

function keyOf(n) {
  if (n.nodeType !== 1) return null;
  return n.getAttribute('data-key') != null ? 'k:' + n.getAttribute('data-key') : (n.id ? 'i:' + n.id : null);
}

function moveHandlers(from, to) {
  const old = from.__on || {}, nu = to.__on || {};
  for (const [ev, fn] of Object.entries(old)) if (nu[ev] !== fn) from.removeEventListener(ev, fn);
  for (const [ev, fn] of Object.entries(nu)) if (old[ev] !== fn) from.addEventListener(ev, fn);
  from.__on = Object.keys(nu).length ? nu : undefined;
  // other component state stashed on the element (e.g. tabs' panel maker) follows the new render
  for (const k of Object.keys(to)) if (k.startsWith('__') && k !== '__on' && k !== '__live') from[k] = to[k];
  to.__live = from;
}

function syncAttrs(from, to) {
  const field = /^(INPUT|TEXTAREA|SELECT)$/.test(from.tagName);
  const keepValue = field && (from === document.activeElement || from.dataset.dirty === '1');
  for (const a of [...from.attributes]) {
    const n = a.name;
    if (to.hasAttribute(n)) continue;
    if (n === 'data-dirty' || n === 'inert') continue;
    if (from.tagName === 'DETAILS' && n === 'open' && from.__toggled) continue;
    if (keepValue && (n === 'value' || n === 'checked')) continue;
    from.removeAttribute(n);
  }
  for (const a of [...to.attributes]) {
    const n = a.name;
    if (from.tagName === 'DETAILS' && n === 'open' && from.__toggled) continue;
    if (keepValue && (n === 'value' || n === 'checked')) continue;
    if (from.getAttribute(n) !== a.value) from.setAttribute(n, a.value);
  }
  if (field && !keepValue) {
    if ('value' in to && from.value !== to.value) from.value = to.value;
    if ('checked' in to && from.checked !== to.checked) from.checked = to.checked;
  }
}

export function morph(from, to) {
  if (!from || !to) return to;
  if (from.nodeType !== to.nodeType || from.nodeName !== to.nodeName) {
    from.replaceWith(to);
    return to;
  }
  if (from.nodeType === 3 || from.nodeType === 8) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
    return from;
  }
  if (from.nodeType !== 1) return from;
  if (from.hasAttribute('data-keep')) { to.__live = from; return from; }
  const st = from.getAttribute('data-state');
  if (st && BUSY.has(st) && !BUSY.has(to.getAttribute('data-state') || '')) {
    moveHandlers(from, to);
    return from;
  }
  syncAttrs(from, to);
  moveHandlers(from, to);
  if (/^(TEXTAREA)$/.test(from.tagName)) return from;  // its text is its value (handled above)
  morphChildren(from, to);
  return from;
}

export function morphChildren(from, to) {
  const nextKids = [...to.childNodes];
  const wanted = new Set(nextKids.map(keyOf));
  for (const c of [...from.childNodes]) { const k = keyOf(c); if (k && !wanted.has(k)) from.removeChild(c); }
  const keyed = new Map();
  for (const c of from.childNodes) { const k = keyOf(c); if (k && !keyed.has(k)) keyed.set(k, c); }
  let cur = from.firstChild;
  for (const nk of nextKids) {
    const k = keyOf(nk);
    let match = null;
    if (k && keyed.has(k)) {
      match = keyed.get(k);
      keyed.delete(k);
    } else if (!k) {
      // the next old one of the same kind; the ones passed over on the way are gone from the new render
      let c = cur;
      while (c && !keyOf(c) && c.nodeName !== nk.nodeName) c = c.nextSibling;
      if (c && !keyOf(c)) {
        match = c;
        while (cur !== c) { const gone = cur; cur = cur.nextSibling; from.removeChild(gone); }
      }
    }
    if (match) {
      if (match !== cur) from.insertBefore(match, cur);
      else cur = cur.nextSibling;
      morph(match, nk);
    } else {
      from.insertBefore(nk, cur);
    }
  }
  // whatever is left after the last placed child is gone from the new render
  while (cur) {
    const next = cur.nextSibling;
    from.removeChild(cur);
    cur = next;
  }
}

const CAN_FOCUS = 'a[href], button, input:not([type="hidden"]), select, textarea, summary';
const ITEM = 'li, article, [data-id], [data-item]', SECTION = 'section, .pl-card, .card';

/* Remembers where the keyboard is inside root; the answer is called after the morph. When the focused thing is still there
   (or drawn again with the same id, data-key or data-akey) it gets the focus back; when it's gone, the next item's first button
   does, else the one before it, else the heading of its part of the page. Nothing happens when focus is somewhere already. */
export function keepFocus(root, doc = document) {
  const a = doc.activeElement;
  if (!a || a === doc.body || a === root || !root.contains(a)) return () => {};
  const sec = a.closest(SECTION), item = a.closest(ITEM);
  const near = item && item.parentNode ? [...item.parentNode.children] : [];
  const i = near.indexOf(item);
  const order = near.slice(i + 1).concat(near.slice(0, Math.max(i, 0)).reverse());
  const names = ['id', 'data-key', 'data-akey'].map(n => [n, a.getAttribute(n)]).filter(x => x[1]);
  const inRoot = n => !!n && n !== root && root.contains(n);
  return () => {
    const now = doc.activeElement;
    if (now && now !== doc.body && now.isConnected !== false) return;
    let t = inRoot(a) ? a : null;
    for (const [n, v] of names) {
      const same = x => x.getAttribute(n) === v;
      t = t || (inRoot(sec) ? [...sec.querySelectorAll(`[${n}]`)].find(same) : null) || [...root.querySelectorAll(`[${n}]`)].find(same);
    }
    for (const n of order) t = t || (inRoot(n) ? n.querySelector(CAN_FOCUS) : null);
    if (!t) {
      t = (inRoot(sec) ? sec.querySelector('h1, h2, h3') : null) || root.querySelector('h1, h2, h3');
      if (t && !t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    }
    if (t) t.focus({ preventScroll: true });
  };
}

/* <details> remember that the owner opened or closed them (so a re-render doesn't undo it). */
export function watchDetails(doc = document) {
  if (doc.__cfDetails) return;
  doc.__cfDetails = true;
  doc.addEventListener('toggle', e => { if (e.target && e.target.tagName === 'DETAILS') e.target.__toggled = true; }, true);
}
