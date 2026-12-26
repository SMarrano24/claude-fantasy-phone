/* The phone's lock screen (v3's words): one field for the phone code, Unlock, and a status line.
   lockScreen({message, busy, standalone, onUnlock(code) -> Promise}) */
import { h } from './h.js';
import { icon } from './icons.js';

const HELP_APP = 'The code is the one you chose when you set up the phone app on your Mac. You type it once; this app remembers it.';
const HELP_SAFARI = 'The code is the one you chose when you set up the phone app on your Mac. After it opens, tap Share → Add to Home Screen: the icon opens unlocked, no code needed.';

export function lockScreen(o = {}) {
  const msg = h('p', { id: 'lockmsg', class: 'lock-msg', role: 'status' }, o.message || '');
  const field = h('input', { id: 'code', type: 'password', class: 'field', autocomplete: 'current-password', autocapitalize: 'none',
    spellcheck: 'false', enterkeyhint: 'go', aria: { describedby: 'lockmsg lockhelp' },
    oninput: () => field.removeAttribute('aria-invalid') });
  const btn = h('button', { type: 'submit', class: 'btn btn-primary btn-lg', id: 'unlockbtn' }, icon('lock'), h('span', { class: 'btn-t' }, 'Unlock'));
  const form = h('form', { class: 'lock-form', id: 'lockform', autocomplete: 'on' },
    h('label', { class: 'label', for: 'code' }, 'Phone code'), field, btn);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (btn.getAttribute('aria-disabled') === 'true') return;
    if (!field.value.trim()) {
      msg.textContent = 'Type your phone code first.';
      msg.className = 'lock-msg bad';
      field.focus();
      return;
    }
    msg.textContent = 'Unlocking… (a few seconds the first time)';
    msg.className = 'lock-msg busy';
    btn.setAttribute('aria-disabled', 'true');
    try {
      await o.onUnlock(field.value);
      field.value = '';
      field.blur();
    } catch (err) {
      msg.textContent = err && err.message ? err.message : 'That code didn’t work. Capitals, spaces and dashes don’t matter.';
      msg.className = 'lock-msg bad';
      btn.removeAttribute('aria-disabled');
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      field.select();
    }
  });
  return h('main', { class: 'lock', id: 'lockmain', tabindex: '-1' },
    h('div', { class: 'lock-card card' },
      h('img', { src: 'icons/icon-180.png', alt: '', class: 'lock-icon', width: '72', height: '72' }),
      h('h1', { class: 'lock-title' }, 'Claude Fantasy'),
      h('p', { class: 'lock-help', id: 'lockhelp' }, o.standalone ? HELP_APP : HELP_SAFARI),
      form, msg));
}
