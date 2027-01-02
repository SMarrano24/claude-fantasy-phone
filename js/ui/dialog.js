/* Sheets and dialogs. One component: a bottom sheet on the phone, a centred panel on the Mac.
     const s = openSheet({title, body, actions, render, onClose, role, label, size, dismiss})
     s.close(result)  s.update(node)  s.el  await s.closed
   - role=dialog (or alertdialog for confirm boxes), aria-modal, named by its title.
   - Focus goes inside (first field, else the first button, else the panel), Tab is kept inside, Esc closes, and focus
     returns to whatever opened it (or the same control after a re-render, matched by id or data-key).
   - Everything behind it is inert (can't be clicked, tabbed to or read) and doesn't scroll.
   - render(ctx): the app calls refreshSheets(ctx) after every new view, so an open sheet updates in place (morph).
   - On the phone it can be dragged down to close (the Close button does the same). */
import { h, uid } from './h.js';
import { icon } from './icons.js';
import { morph, keepFocus } from './morph.js';

const stack = [];
const TOO_SOON = 400;      // ms: a second press this soon belongs to the button that opened the box, not to its answer
let pressed = null;        // the last button clicked: Safari's engine doesn't focus a button you click, so activeElement can't say
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('click', e => { pressed = (e.target && e.target.closest && e.target.closest('button, a[href], summary')) || null; }, true);
const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

function layer() {
  let l = document.getElementById('layer');
  if (!l) { l = h('div', { id: 'layer', class: 'layer' }); document.body.appendChild(l); }
  return l;
}

function setInert() {
  const top = stack[stack.length - 1];
  for (const el of document.body.children) {
    if (el.id === 'layer' || el.id === 'toasts' || el.tagName === 'SCRIPT') continue;
    if (top) { el.setAttribute('inert', ''); el.setAttribute('aria-hidden', 'true'); }
    else { el.removeAttribute('inert'); el.removeAttribute('aria-hidden'); }
  }
  stack.forEach((s, i) => {
    if (i < stack.length - 1) { s.wrap.setAttribute('inert', ''); s.wrap.setAttribute('aria-hidden', 'true'); }
    else { s.wrap.removeAttribute('inert'); s.wrap.removeAttribute('aria-hidden'); }
  });
  document.documentElement.classList.toggle('noscroll', !!top);
}

export const openCount = () => stack.length;
export const topSheet = () => stack[stack.length - 1] || null;

function focusables(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter(e => !e.closest('[inert]') && e.getClientRects().length && !e.hasAttribute('disabled'));
}

function findAgain(opener) {
  if (opener && opener.isConnected) return opener;
  if (!opener) return null;
  const id = opener.id, key = opener.getAttribute && opener.getAttribute('data-key');
  if (id) { const e = document.getElementById(id); if (e) return e; }
  if (key) { const e = document.querySelector(`[data-key="${CSS.escape(key)}"]`); if (e) return e; }
  return null;
}

export function openSheet(o = {}) {
  const at = document.activeElement;
  const opener = o.opener || (pressed && at && at.contains && at.contains(pressed) ? pressed : at);  // a click leaves the focus on the page around the button
  const tid = uid('sheet-t'), did = uid('sheet-d');
  const closeBtn = h('button', { type: 'button', class: 'btn btn-quiet btn-icon sheet-x', aria: { label: o.closeLabel || 'Close' },
    title: o.closeLabel || 'Close' }, icon('close'));
  const title = h('h2', { id: tid, class: 'sheet-title' }, o.title || '');
  const body = h('div', { class: 'sheet-body', id: did });
  const foot = h('div', { class: 'sheet-foot' });
  const grab = h('div', { class: 'sheet-grab', aria: { hidden: 'true' } });
  const head = h('div', { class: 'sheet-head' }, grab, h('div', { class: 'sheet-head-row' },
    o.kicker ? h('div', { class: 'sheet-titles' }, h('p', { class: 'label sheet-kicker' }, o.kicker), title) : title, o.dismiss === false ? null : closeBtn));
  const panel = h('div', {
    class: ['sheet', 'sheet-' + (o.size || 'md'), o.class], role: o.role || 'dialog', tabindex: '-1',
    aria: { modal: 'true', labelledby: tid, describedby: o.describe ? did : null },
  }, head, body, foot);
  const scrim = h('div', { class: 'scrim' });
  const wrap = h('div', { class: 'sheet-wrap' }, scrim, panel);

  let done = false, resolve;
  const closed = new Promise(r => { resolve = r; });
  const s = { el: panel, wrap, body, foot, render: o.render, opener, closed, data: o.data };

  function fill(node) {
    if (node == null) return;
    const next = h('div', { class: 'sheet-body', id: did }, typeof node === 'function' ? node() : node);
    const back = keepFocus(panel);
    morph(body, next);
    back();
  }
  function fillFoot(actions) {
    const next = h('div', { class: 'sheet-foot' }, actions || null);
    morph(foot, next);
    foot.hidden = !foot.childNodes.length;
  }
  s.update = (node, actions) => { fill(node); if (actions !== undefined) fillFoot(actions); };
  s.setTitle = t => { title.textContent = t; };
  s.close = (result) => {
    if (done) return;
    done = true;
    const i = stack.indexOf(s);
    if (i >= 0) stack.splice(i, 1);
    document.removeEventListener('keydown', onKey, true);
    panel.classList.remove('in');
    const finish = () => { wrap.remove(); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else { setTimeout(finish, 260); }
    setInert();
    const back = findAgain(opener);
    const target = back || (stack.length ? stack[stack.length - 1].el : document.getElementById('main'));
    if (target && target.focus) target.focus({ preventScroll: !!back });
    if (o.onClose) { try { o.onClose(result); } catch (e) { /* the sheet is closed either way */ } }
    resolve(result);
  };

  function onKey(e) {
    if (stack[stack.length - 1] !== s) return;
    if ((e.key === 'Enter' && (e.repeat || Date.now() - opened < TOO_SOON)) || (e.key === ' ' && Date.now() - opened < TOO_SOON)) {
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) { e.preventDefault(); e.stopPropagation(); return; }
    }
    if (e.key === 'Escape' && o.dismiss !== false) { e.preventDefault(); e.stopPropagation(); s.close(); return; }
    if (e.key === 'Tab') {
      const f = focusables(panel);
      if (!f.length) { e.preventDefault(); panel.focus(); return; }
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  closeBtn.addEventListener('click', () => s.close());
  // a double click on the button that opened this lands its second click in here (on the edge, or on an answer): it doesn't count
  const opened = Date.now();
  wrap.addEventListener('click', e => { if (e.detail > 1 && Date.now() - opened < TOO_SOON) { e.preventDefault(); e.stopPropagation(); } }, true);
  if (o.dismiss !== false) scrim.addEventListener('click', () => { if (Date.now() - opened >= TOO_SOON) s.close(); });
  dragToClose(head, panel, () => o.dismiss !== false && s.close());

  fill(o.render ? () => o.render(o.ctx) : o.body);
  fillFoot(o.actions);
  layer().appendChild(wrap);
  stack.push(s);
  setInert();
  document.addEventListener('keydown', onKey, true);
  // the keyboard goes in at once (a window that isn't drawing yet would keep it on the page behind); the slide follows
  const want = o.initialFocus ? panel.querySelector(o.initialFocus) : null;
  const field = panel.querySelector('.sheet-body input:not([type="hidden"]), .sheet-body textarea, .sheet-body select');
  (want || (o.focusField !== false && field) || panel).focus({ preventScroll: true });
  requestAnimationFrame(() => panel.classList.add('in'));
  return s;
}

/* After each new view: open sheets with a render() redraw in place. */
export function refreshSheets(ctx) {
  for (const s of stack) if (s.render) { try { s.update(() => s.render(ctx)); } catch (e) { /* keep the old content */ } }
}

export function closeAll() {
  while (stack.length) stack[stack.length - 1].close();
}

function dragToClose(handle, panel, close) {
  let y0 = null, dy = 0;
  handle.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || e.target.closest('button')) return;
    if (!matchMedia('(max-width: 47.99em)').matches) return;
    y0 = e.clientY; dy = 0;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', e => {
    if (y0 == null) return;
    dy = Math.max(0, e.clientY - y0);
    panel.style.transform = dy ? `translateY(${dy}px)` : '';
  });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    panel.style.transform = '';
    if (dy > 90) close();
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
