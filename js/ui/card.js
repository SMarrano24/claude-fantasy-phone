/* Cards and list rows: the two containers every place is made of.

   card({title, kicker, meta, sport, level, as, h, actions, key, class, id}, ...body)
     A hairline card. sport ('football'|'hockey') adds the sport-coloured top stripe; level ('urgent'|'warn'|'info'|
     'good') adds a coloured edge AND a word in the kicker (never colour alone). `h` is the heading level (2 by default).

   list(rows, {label, class})  ->  <ul> of rows
   row({title, text, meta, lead, trail, level, onClick, href, key, label, current})
     One line you can tap. With onClick the whole row is ONE button (title, text and meta inside it); with href it is a
     link. trail (e.g. a count or a chevron) sits on the right. */
import { h } from './h.js';
import { icon } from './icons.js';

export const LEVEL_WORD = { urgent: 'Needs you now', warn: 'Keep an eye on', info: 'FYI', good: 'All set' };

export function card(o = {}, ...body) {
  const H = 'h' + Math.min(6, Math.max(2, o.h || 2));
  const head = (o.title || o.kicker || o.meta) ? h('div', { class: 'card-head' },
    h('div', { class: 'card-titles' },
      o.kicker ? h('p', { class: 'label card-kicker' }, o.kicker) : null,
      o.title ? h(H, { class: 'card-title', id: o.titleId || null }, o.title) : null),
    o.meta ? h('div', { class: 'card-meta' }, o.meta) : null) : null;
  return h(o.as || 'section', {
    class: ['card', o.sport && 'card-sport s-' + o.sport, o.level && 'lv-' + o.level, o.class],
    key: o.key, id: o.id, aria: { labelledby: o.titleId || null, label: o.label || null },
  }, head, body, o.actions ? h('div', { class: 'card-actions' }, o.actions) : null);
}

export function list(rows, o = {}) {
  return h('ul', { class: ['rows', o.class], role: 'list', aria: { label: o.label } }, rows);
}

export function row(o = {}) {
  const inner = [
    o.lead ? h('span', { class: 'row-lead' }, o.lead) : null,
    h('span', { class: 'row-main' },
      h('span', { class: 'row-title' }, o.title),
      o.text ? h('span', { class: 'row-text' }, o.text) : null),
    o.meta != null ? h('span', { class: 'row-meta' }, o.meta) : null,
    o.trail !== undefined ? o.trail : ((o.onClick || o.href) ? icon('chevron', { class: 'row-chev' }) : null),
  ];
  const lv = o.level ? 'lv-' + o.level : null;
  let body;
  if (o.onClick) {
    body = h('button', { type: 'button', class: ['row', 'row-btn', lv], onclick: o.onClick, aria: { label: o.label, current: o.current },
      id: o.id }, inner);
  } else if (o.href) {
    const ext = /^https?:/i.test(o.href);
    body = h('a', { href: o.href, class: ['row', 'row-btn', lv], target: ext ? '_blank' : null, rel: ext ? 'noopener noreferrer' : null,
      aria: { label: o.label, current: o.current }, id: o.id }, inner, ext ? h('span', { class: 'sr' }, ' (opens outside the app)') : null);
  } else {
    body = h('div', { class: ['row', lv], id: o.id }, inner);
  }
  return h('li', { class: 'row-li', key: o.key }, body, o.after || null);
}

/* A small pill with a word in it (status, verdict). tone: good|warn|bad|info|muted. */
export const pill = (textValue, tone = 'muted', o = {}) =>
  h('span', { class: ['pill', 'tone-' + tone, o.class], title: o.title || null }, o.icon ? icon(o.icon) : null, textValue);

/* A count badge with its meaning for screen readers: badge(3, 'need you') reads "3 need you". */
export const badge = (n, meaning, tone = 'bad') => n ? h('span', { class: ['badge', 'tone-' + tone] },
  String(n), meaning ? h('span', { class: 'sr' }, ' ' + meaning) : null) : null;

/* Label / value pairs (a stat block). */
export const stats = items => h('dl', { class: 'stats' }, items.filter(Boolean).map(([k, v]) =>
  h('div', { class: 'stat' }, h('dt', { class: 'label' }, k), h('dd', { class: 'num' }, v))));
