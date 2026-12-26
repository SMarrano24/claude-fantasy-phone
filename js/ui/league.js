/* The league switcher: All + one chip per league (Today, Team, Trades). A radiogroup (arrow keys move and choose).
   Each chip: the sport's icon and colour dot, the league's own name (its site and sport when it has none), and a "needs
   you" dot with the same words for screen readers. It's the one switcher: the shell puts it under the title.
     leagueSwitcher({leagues, value, onChange, all: true, needs: {key: n}}) */
import { h } from './h.js';
import { sportIcon } from './icons.js';
import { segmented } from './tabs.js';

const SITE = { espn: 'ESPN', yahoo: 'Yahoo' };

export function chipName(l, leagues) {
  const sport = l.sport ? l.sport[0].toUpperCase() + l.sport.slice(1) : '';
  const where = `${SITE[l.site] || ''} ${sport}`.trim() || 'League';
  const twins = (leagues || []).filter(x => x.name === l.name).length > 1;  // two leagues with one name
  return !l.name ? where : twins ? `${l.name} · ${where}` : l.name;
}

/* An offer whose time ran out can't be answered any more: it leaves Needs you, Offers for you and with them every count and
   dot (the view may be hours old, so this device's own clock says when). An agreed trade (when_text) stays. -> view parts */
export function stillOpen(view, now = Date.now()) {
  const out = o => !!o && !!o.expires && o.expires.at != null && !o.when_text && Date.parse(String(o.expires.at)) <= now;
  const tr = view.trades;
  const by = tr && tr.by_league && Object.values(tr.by_league).some(b => ((b && b.offers_in) || []).some(out))
    ? Object.fromEntries(Object.entries(tr.by_league).map(([k, b]) => [k, b && b.offers_in ? Object.assign({}, b, { offers_in: b.offers_in.filter(o => !out(o)) }) : b])) : null;
  return Object.assign({}, Array.isArray(view.needs_you) ? { needs_you: view.needs_you.filter(i => !out(i.offer)) } : {}, by ? { trades: Object.assign({}, tr, { by_league: by }) } : {});
}

/* How many things in a league need the owner (urgent items + offers sent to them). */
export function needsByLeague(view) {
  const out = {};
  for (const it of (view && view.needs_you) || []) if (it.league && it.level === 'urgent') out[it.league] = (out[it.league] || 0) + 1;
  const by = (view && view.trades && view.trades.by_league) || {};
  for (const [k, v] of Object.entries(by)) if (v && v.offers_in && v.offers_in.length) out[k] = (out[k] || 0) + v.offers_in.length;
  return out;
}

export function leagueSwitcher(o = {}) {
  const leagues = o.leagues || [];
  const needs = o.needs || {};
  if (leagues.length < 2 && !o.always) return null;  // one league: nothing to switch (v3)
  const opts = [];
  if (o.all !== false) {
    const n = Object.values(needs).reduce((a, b) => a + b, 0);
    opts.push({ value: '', label: 'All leagues', icon: null, sub: null, needs: n });
  }
  for (const l of leagues) opts.push({ value: l.key, label: chipName(l, leagues), sport: l.sport, needs: needs[l.key] || 0, full: l.name });
  const seg = segmented({
    id: o.id || 'league-switch', key: 'league-switch', label: o.label || 'League', class: 'leagues', value: o.value || '',
    options: opts.map(x => ({
      value: x.value, hint: x.full || null,
      icon: x.sport ? h('span', { class: ['lg-dot', 's-' + x.sport], aria: { hidden: 'true' } }, sportIcon(x.sport)) : null,
      label: x.needs ? [h('span', { class: 'lg-name' }, x.label), h('span', { class: 'needs-dot', aria: { hidden: 'true' } }), h('span', { class: 'sr' }, `, ${x.needs} need${x.needs === 1 ? 's' : ''} you`)] : h('span', { class: 'lg-name' }, x.label),
    })),
    onChange: o.onChange,
  });
  return h('div', { class: 'league-bar', key: 'league-bar' }, seg);
}
