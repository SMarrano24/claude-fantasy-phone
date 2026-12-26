/* Every screen's other states: loading (skeleton), nothing there (empty), it broke (error with Try again), and the
   banners along the top (an alert from the crew, offline, "this is old").
   The words for these states, where the shell writes them, are plain and say what to do next. Python's view.json carries
   the words for everything about the leagues; these few are about the page itself. */
import { h } from './h.js';
import { icon } from './icons.js';
import { button } from './button.js';

export function skeleton(o = {}) {
  const lines = o.lines || 3;
  return h('div', { class: ['skel', o.card !== false && 'card', o.class], aria: { busy: 'true' }, role: 'status', key: o.key },
    h('span', { class: 'sr' }, o.label || 'Loading…'),
    o.title !== false ? h('div', { class: 'skel-bar skel-title', aria: { hidden: 'true' } }) : null,
    Array.from({ length: lines }, (_, i) => h('div', { class: 'skel-bar', style: { width: (92 - i * 13) + '%' }, aria: { hidden: 'true' } })));
}

/* Nothing there. A quiet list icon; the check mark (icon: 'check') is only for good news, like "Nothing needs you". */
export function empty(o = {}) {
  return h('div', { class: ['empty', o.icon === 'check' && 'is-good', o.class], key: o.key },
    icon(o.icon || 'list', { class: 'empty-ico' }),
    o.title ? h(o.h ? 'h' + o.h : 'p', { class: 'empty-title' }, o.title) : null,
    o.text ? h('p', { class: 'empty-text' }, o.text) : null,
    o.action || null);
}

export function errorBox(o = {}) {
  return h('div', { class: ['error-box', o.class], role: o.alert ? 'alert' : null, key: o.key },
    icon('error', { class: 'error-ico' }),
    h('div', { class: 'error-main' },
      h('p', { class: 'error-title' }, o.title || 'This part didn’t load.'),
      o.text ? h('p', { class: 'error-text' }, o.text) : null,
      o.onRetry ? button({ label: o.retryLabel || 'Try again', icon: 'refresh', kind: 'ghost', size: 'sm', once: false,
        waitText: 'Trying…', onClick: o.onRetry }) : null,
      o.action || null));
}

/* banner({level, title, text, action, key, word}): a strip across the top of the page. level: urgent|warn|info|good.
   The level is said in a word as well as the colour (word: null leaves it out, for banners whose title already says it). */
const BANNER_WORD = { urgent: 'Urgent', warn: 'Heads up', info: 'FYI', good: 'All set' };
export function banner(o = {}) {
  const lv = o.level || 'info';
  const word = o.word === undefined ? BANNER_WORD[lv] : o.word;
  return h('section', { class: ['banner', 'lv-' + lv, o.class], key: o.key, aria: { label: o.label || o.title } },
    icon(o.icon || (lv === 'urgent' || lv === 'warn' ? 'alert' : lv === 'good' ? 'check' : 'info'), { class: 'banner-ico' }),
    h('div', { class: 'banner-main' },
      word ? h('p', { class: 'label banner-k' }, word) : null,
      o.title ? h('p', { class: 'banner-title' }, o.title) : null,
      o.text ? h('p', { class: 'banner-text' }, o.text) : null),
    o.action ? h('div', { class: 'banner-act' }, o.action) : null);
}

export function offlineBanner(lastText) {
  return banner({
    key: 'offline', level: 'warn', icon: 'offline', word: null, title: 'You’re offline.',
    text: lastText ? `Showing the copy from ${lastText}. It updates when you’re back online.` : 'It updates when you’re back online.',
  });
}

/* stale: {title, text, onCheck}: the data is old (the crew hasn't run, or the last look for news failed). */
export function staleBanner(o = {}) {
  return banner({
    key: 'stale', level: 'warn', icon: 'clock', word: null, title: o.title || 'This may be out of date.', text: o.text || '',
    action: o.onCheck ? button({ label: 'Check now', icon: 'refresh', size: 'sm', once: false, quiet: true, waitText: 'Checking…',
      onClick: o.onCheck }) : null,
  });
}
