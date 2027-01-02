/* A switch (role=switch) with its visible label and an optional hint.
     toggle({id, label, hint, checked, onChange(next) -> result?, onText, offText})
   The switch flips only when the change worked (v3 rule: "the page flips only its own switch, and only on ok"): while
   onChange works it shows busy; {ok:false, message} leaves it as it was and says why. The state is also written in words
   next to it (On / Off), so it never relies on colour or position alone. */
import { h, uid } from './h.js';
import { toast } from './toast.js';
import { live } from './morph.js';

export function toggle(o = {}) {
  const id = o.id || uid('sw');
  const on = !!o.checked;
  const lab = h('span', { class: 'switch-label', id: id + '-l' }, o.label);
  const hint = o.hint ? h('span', { class: 'switch-hint', id: id + '-h' }, o.hint) : null;
  const state = h('span', { class: 'switch-state', aria: { hidden: 'true' } }, on ? (o.onText || 'On') : (o.offText || 'Off'));
  const btn = h('button', {
    type: 'button', role: 'switch', id, class: 'switch', key: id,
    aria: { checked: on ? 'true' : 'false', labelledby: id + '-l', describedby: hint ? id + '-h' : null },
    onclick: e => flip(e.currentTarget),
  }, h('span', { class: 'switch-track' }, h('span', { class: 'switch-thumb' })));
  const row = h('div', { class: ['switch-row', o.class], key: 'row-' + id },
    h('div', { class: 'switch-text' }, lab, hint), h('div', { class: 'switch-ctl' }, state, btn));

  async function flip(b) {
    b = live(b);
    if (b.getAttribute('aria-busy') === 'true' || b.getAttribute('aria-disabled') === 'true') return;
    const next = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-busy', 'true');
    let res;
    try { res = o.onChange ? await o.onChange(next) : { ok: true }; } catch (e) { res = { ok: false, message: (e && e.message) || '' }; }
    b.removeAttribute('aria-busy');
    if (res && res.cancelled) return;  // e.g. the owner said no in a confirm box
    if (res && res.ok === false) {
      toast(res.message || 'That didn’t change. Try again.', { level: 'bad' });
      return;
    }
    b.setAttribute('aria-checked', next ? 'true' : 'false');
    const st = b.parentElement && b.parentElement.querySelector('.switch-state');
    if (st) st.textContent = next ? (o.onText || 'On') : (o.offText || 'Off');
    if (res && res.message) toast(res.message, { level: 'good' });
  }
  if (o.disabled) btn.setAttribute('aria-disabled', 'true');
  return row;
}
