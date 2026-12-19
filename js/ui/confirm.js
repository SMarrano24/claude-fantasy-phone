/* The app's own confirm box (never window.confirm: it blocks the page and can't be styled or read well).
     if (await confirmBox({title, text, yes, no, danger, careful})) { … }
   Resolves true only when the owner presses the yes button. Esc, the scrim, Close and the no button all mean no.
   A risky question (danger) starts on the no button, so a stray Enter never says yes; so does one that lets the crew act by
   itself (careful: the same start, without the red button). Used for every rule-mandated
   question: autopilot On, accepting a trade, Disconnect, sending a trade the front office said Don't / Close call /
   hasn't reviewed, calling a meeting (the Action's confirm {title, text, yes, no} comes from Python's words files). */
import { h } from './h.js';
import { openSheet } from './dialog.js';

export function confirmBox(o = {}) {
  let answer = false;
  const no = h('button', { type: 'button', class: 'btn btn-ghost', 'data-answer': 'no' }, h('span', { class: 'btn-t' }, o.no || 'Cancel'));
  const yes = h('button', { type: 'button', class: ['btn', o.danger ? 'btn-danger' : 'btn-primary'], 'data-answer': 'yes' },
    h('span', { class: 'btn-t' }, o.yes || 'OK'));
  const s = openSheet({
    title: o.title || 'Are you sure?', role: 'alertdialog', size: 'sm', class: 'confirm', describe: true,
    body: [o.text ? h('p', { class: 'confirm-text' }, o.text) : null, o.detail || null],
    actions: [no, yes], focusField: false,
    initialFocus: o.danger || o.careful ? '[data-answer="no"]' : '[data-answer="yes"]',
  });
  s.foot.querySelector('[data-answer="no"]').addEventListener('click', () => s.close(false));
  s.foot.querySelector('[data-answer="yes"]').addEventListener('click', () => { answer = true; s.close(true); });
  return s.closed.then(() => answer);
}
