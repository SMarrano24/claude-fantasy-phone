/* Claude Fantasy v4: the one front end, for the Mac window and the phone.

   Boot: pick the data source (source.js), load the view, draw the shell (side bar on the Mac, tab bar on the phone),
   then the current place. A new view (pushed by the Mac window, found by the phone's check, or the stub's tick) is
   drawn IN PLACE: the place renders again and morph() patches the page, so focus, scroll, open sheets, typed text and
   buttons in the middle of their work all stay. The page never reloads to show new data.

   Places: web/js/places/<id>.js (today, team, trades, office, settings), loaded on first visit. A place module's
   default export:
     { title: 'Today' | (ctx) => string,      // the h1, drawn by the shell (unless the place renders its own <h1>)
       subtitle?: (ctx) => string|Node,       // one line under the h1
       leagues?: true,                        // the shell puts the league switcher under the header
       render(ctx) -> Node }                  // called on every new view / league / route change; return fresh nodes
   ctx: view, league ('' = all), leagues (the chosen ones), allLeagues, setLeague(k), place, params, go(place, params),
        act(action) (runs an Action: confirm, then the source, then opens any link), actionButton(action, opts),
        actionRow(actions, opts), sheet(opts) (dialog.openSheet), confirm(opts), toast(text, opts), state (per-place
        memory: get(k, dflt) / set(k, v)), sent (phone "sent, waiting" marks), clearSent(id), help(term), rerender(),
        refresh(manual), source (kind, status, gh, lock), isMac, isPhone, narrow, ui (every component).
   Handlers must use e.currentTarget (or ui.live(el)), never an element captured at render time (see ui/morph.js).

   Routes: #today | #team | #trades | #office | #settings, with ?league=<key>&… after it (#team?league=espn-fhl).
   Also understood: v3 Mac links (#league=<key>&room=<room>) and the phone's notification links (./?tab=…&league=…&moves=…).
   Keys (Mac): ⌘1-⌘4 the places, ⌘, Settings, ⌘L the next league; ignored in a dialog. Never a plain letter or number: those
   belong to voice control and screen readers.
   The view is tidied once, here, before any place sees it (tidy): no empty leagues, and how old the last check is
   (view.fresh) by this device's own clock, worked out again every minute, and no offer whose time ran out. view.fresh.banner is true while the bar along the
   top says it, so no place says it a second time.
   window.CF: update(view) (the Mac window calls this), go(place, params), act(action), toast(text), view(), state(),
   canReload() (false while the owner is mid-something), result(mark, {ok, said}) (a slow press ended: places/today.js). */
import * as crypt from './crypt.js';
import { makeSource, resolveKind, sentMarks, clearSent, canOpen, openOutside, SourceError, HERE_ONLY } from './source.js';
import * as ui from './ui/index.js';
import { h, clear } from './ui/h.js';
import { icon } from './ui/icons.js';
import { morph, keepFocus, watchTyping, watchDetails } from './ui/morph.js';
import { openSheet, refreshSheets, closeAll, openCount } from './ui/dialog.js';
import { confirmBox } from './ui/confirm.js';
import { toast, carried } from './ui/toast.js';
import { setActor, actionButton, actionRow, canSend, macLine } from './ui/action.js';
import { skeleton, errorBox, offlineBanner, staleBanner, banner } from './ui/states.js';
import { leagueSwitcher, needsByLeague, stillOpen } from './ui/league.js';
import { watchTheme } from './ui/theme.js';
import { lockScreen } from './ui/lock.js';
import { watchGestures } from './ui/gestures.js';
import { when, whenIn, freshness } from './ui/fmt.js';

export const PLACES = [
  { id: 'today', label: 'Today', icon: 'today', key: '1', leagues: true },
  { id: 'team', label: 'Team', icon: 'team', key: '2', leagues: true },
  { id: 'trades', label: 'Trades', icon: 'trades', key: '3', leagues: true },
  { id: 'office', label: 'Front office', icon: 'office', key: '4' },
  { id: 'settings', label: 'Settings', icon: 'settings', key: ',' },
];
const HIDDEN = { kit: { id: 'kit', label: 'Components', icon: 'list' } };
const ROOM = { gameday: 'today', lineup: 'team', scout: 'team', scouting: 'team', wire: 'team', war: 'trades', office: 'office',
  crew: 'settings', playbook: 'settings', today: 'today', team: 'team', trades: 'trades', settings: 'settings', league: 'team', moves: 'today' };
const UI_KEY = 'cf-ui';

/* ---------------- routes (pure: tested in jsc) ---------------- */
export function parseRoute(hash, search) {
  const out = { place: '', params: {} };
  const q = new URLSearchParams(search || '');
  // the phone's notification links (fantasy push): ./?tab=lineup&league=<key>, tab=gameday|moves, moves=offers|done, tab=crew
  const tab = q.get('tab'), mv = q.get('moves');
  if (tab) out.place = ROOM[tab] || '';
  if (mv === 'offers') { out.place = 'trades'; out.params.seg = 'offers'; }
  if (tab === 'crew' || mv === 'done') { out.place = 'settings'; out.params.then = 'crew'; }
  if (q.get('league') && q.get('league') !== 'all') out.params.league = q.get('league');
  let hs = String(hash || '').replace(/^#\/?/, '');
  if (hs) {
    let name = '', rest = hs;
    const qi = hs.indexOf('?');
    if (qi >= 0) { name = hs.slice(0, qi); rest = hs.slice(qi + 1); } else if (!hs.includes('=')) { name = hs; rest = ''; } else { rest = hs; }
    const p = new URLSearchParams(rest);
    for (const [k, v] of p) out.params[k] = v;
    if (out.params.room) { name = name || ROOM[out.params.room] || ''; delete out.params.room; }  // v3 Mac: #league=&room=
    if (out.params.league === 'all') out.params.league = '';
    const known = PLACES.some(x => x.id === name) || HIDDEN[name];
    if (name && known) out.place = name;
    else if (name && ROOM[name]) out.place = ROOM[name];
  }
  return out;
}

export function routeHash(place, params = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') p.set(k, v);
  const s = p.toString();
  return '#' + place + (s ? '?' + s : '');
}

/* ---------------- this iPhone's own fairness level ---------------- */
/* v3's phone let Sam pick how fair the trade ideas are without changing the Mac's setting; the choice stays on this iPhone
   (cf-ui's "fair", the name v3 used). Python sends the ideas at every other level along (trades.at, fantasy/out/phone.py).
   What's waiting for an answer stays first at any level, as in v3. t: the view's trades as they came; level: this iPhone's
   choice, or '' for the Mac's. Never changes t (it goes along as "came"). */
export function atLevel(t, level) {
  if (!t || !t.at || !Array.isArray(t.levels) || !t.fair_action) return t;
  const on = level && (level === t.fairness || t.at[level]) ? level : t.fairness;
  const levels = t.levels.map(v => Object.assign({}, v, { hint: `${v.hint || ''} Only on this iPhone.`.trim() }));
  const by = {};
  for (const [k, b] of Object.entries(t.by_league || {})) {
    const x = on === t.fairness ? null : (t.at[on] || {})[k];
    if (!x) { by[k] = b; continue; }
    const ideas = x.ideas || [], there = new Set(ideas.map(i => i.id));
    const waiting = (b.ideas || []).filter(i => i.item && i.status === 'pending' && !there.has(i.id));
    by[k] = Object.assign({}, b, x, { ideas: waiting.concat(ideas.filter(i => i.status === 'pending'), ideas.filter(i => i.status !== 'pending')) });
  }
  return Object.assign({}, t, { came: t, fairness: on, levels, by_league: by, fair_action: Object.assign({}, t.fair_action, { cmd: HERE_ONLY }) });
}

/* ---------------- the app ---------------- */
const S = {
  source: null, view: null, place: 'today', params: {}, league: '', mods: {}, loading: {}, failed: {},
  ui: { league: '', place: 'today', mem: {}, at: 0 }, locked: false, narrow: false, asked: false,
};

function readUI() {
  const u = crypt.readJSON(UI_KEY) || {};
  // v3's phone kept {league, tab, seg, open, at}; keep what fits
  const place = u.place || ROOM[u.tab] || 'today';
  return { league: u.league || '', place, mem: u.mem && typeof u.mem === 'object' ? u.mem : {}, seg: u.seg || {}, open: u.open || {}, at: u.at || 0, fair: typeof u.fair === 'string' ? u.fair : '' };
}
function saveUI() {
  S.ui.at = Date.now();
  S.ui.league = S.league; S.ui.place = S.place;
  crypt.writeJSON(UI_KEY, S.ui);
}

const $ = sel => document.querySelector(sel);
const placeInfo = id => PLACES.find(p => p.id === id) || HIDDEN[id] || PLACES[0];

function leaguesOf(view) { return (view && Array.isArray(view.leagues)) ? view.leagues : []; }

function ctxFor(mod) {
  const v = S.view || {};
  const all = leaguesOf(v);
  const chosen = S.league ? all.filter(l => l.key === S.league) : all;
  const mem = S.ui.mem[S.place] || (S.ui.mem[S.place] = {});
  return {
    view: v, place: S.place, params: S.params, route: { place: S.place, params: S.params },
    league: S.league || 'all', leagues: chosen.length ? chosen : all, allLeagues: all, leagueOf: k => all.find(l => l.key === k) || null,
    setLeague, go, act, actionButton, actionRow, confirm: confirmBox, toast,
    sheet: o => openSheet(Object.assign({ ctx: null }, o)),
    // open(fn(close), {title}): a sheet whose body the place builds; resolves when it closes
    open: (fn, o = {}) => {
      const s = openSheet(Object.assign({ title: o.title || '', label: o.title ? null : 'Details' }, o, { body: null }));
      try { s.update(fn(r => s.close(r))); } catch (e) { console.error(e); s.close(); }
      if (!o.title) { const hd = s.body.querySelector('h1, h2, h3'); s.setTitle(hd ? hd.textContent : 'Details'); }
      return s.closed;
    },
    state: { get: (k, d) => (k in mem ? mem[k] : d), set: (k, val) => { mem[k] = val; saveUI(); } },
    sent: S.source && S.source.kind === 'phone' ? sentMarks(v) : {}, clearSent: id => { clearSent(id); rerender(); },
    help: term => ((v.help || {})[term] || ''),
    rerender: focusId => {
      rerender();
      if (focusId) { const el = document.getElementById(focusId); if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); }
    },
    refresh: manualCheck,
    source: S.source, kind: S.source ? S.source.kind : 'stub', isMac: !!S.source && S.source.kind === 'mac',
    isPhone: !!S.source && S.source.kind === 'phone', narrow: S.narrow, lockNow,
    ui: kitFor(), mod,
    leagueBar: () => leagueBarFor(mod),
  };
}

/* ctx.ui: every component, plus the short forms the places call (confirm(c), skeleton(n), empty(o), error({text,
   retry}), sw({label, checked, onChange -> bool}), segmented({name, label, options, value, onChange}), theme.get/set). */
let KIT = null;
function kitFor() {
  if (KIT) return KIT;
  KIT = Object.assign({}, ui, {
    actionButton, actionRow,
    confirm: c => confirmBox(c || {}),
    skeleton: o => ui.skeleton(typeof o === 'number' ? { lines: o } : (o || {})),
    error: o => ui.errorBox({ title: o.title, text: o.text, alert: o.alert,
      onRetry: o.retry || o.onRetry ? async () => { const r = await (o.retry || o.onRetry)(); return r && typeof r === 'object' ? r : { ok: true }; } : null }),
    sw: o => ui.toggle(Object.assign({}, o, {
      onChange: async next => { const r = await o.onChange(next); return r === false ? { cancelled: true } : r === true || r == null ? { ok: true } : r; },
    })),
    segmented: o => ui.segmented(Object.assign({ id: o.id || o.name }, o, {
      onChange: async v => { const r = await o.onChange(v); return r === false ? { ok: false, cancelled: true } : r; },  // false: the owner said no
    })),
    theme: { get: ui.getTheme, set: ui.setTheme },
  });
  return KIT;
}

/* The one way an Action runs: confirm (if it asks and wasn't asked yet), the source, then any link it hands back. */
async function act(action, opts = {}) {
  if (!action) return { ok: false };
  if (action.confirm && !opts.confirmed && !action.confirmed) {
    const c = action.confirm;
    if (!await confirmBox({ title: c.title, text: c.text, yes: c.yes, no: c.no, danger: !!action.danger, careful: !!(action.careful || c.careful) })) return { cancelled: true };
  }
  if (action.kind === 'set_fairness' && action.cmd === HERE_ONLY) return setFair((action.args || {}).level);
  let res;
  try { res = await S.source.act(action); } catch (e) { res = { ok: false, message: (e && e.message) || 'Couldn’t reach your crew. Nothing was sent.' }; }
  res = res || { ok: true };
  if (res.message && !res.said) res.said = res.message;  // the places read said, the components message
  if (res.said && !res.message) res.message = res.said;
  if (res.open_url && canOpen(res.open_url)) {
    if (S.source.kind === 'mac') { try { await S.source.act({ kind: 'open', args: { url: res.open_url } }); } catch (e) { /* the message still shows */ } }
    else openOutside(res.open_url);
  }
  if (S.source.kind === 'phone' && res.ok) setTimeout(rerender, 0);  // the "sent, waiting" mark shows at once
  return res;
}

function setFair(level) {
  const lv = ((S.view.trades || {}).levels || []).find(x => x.key === level);
  if (!lv) return { ok: false, message: 'That isn’t one of the choices.' };
  S.ui.fair = level;
  saveUI();
  tidy(S.view);
  setTimeout(rerender, 0);  // once the switch itself has settled
  return { ok: true, message: `Trade ideas now show “${lv.label}”, on this iPhone only.` };
}

/* The leagues in the order the chips have them: a place with one league at a time has no "All leagues" (''). null: nothing
   to switch here. */
function leagueOrder() {
  const ls = leaguesOf(S.view);
  if (ls.length < 2 || !placeInfo(S.place).leagues) return null;
  const one = $('#main [data-one-league]');
  return { order: (one ? [] : ['']).concat(ls.map(l => l.key)), at: S.league || (one ? one.getAttribute('data-league') : '') };
}
function moveTo(key) {
  setLeague(key);
  toast((S.league && (leaguesOf(S.view).find(l => l.key === S.league) || {}).name) || 'All leagues');
}

function setLeague(key) {
  S.league = key || '';
  saveUI();
  replaceHash();
  rerender();
  return { ok: true };
}

function go(place, params = {}) {
  location.hash = routeHash(place, Object.assign({}, params.league === undefined && S.league ? { league: S.league } : {}, params));
}

function replaceHash() {
  const p = Object.assign({}, S.params);
  if (S.league) p.league = S.league; else delete p.league;
  const hs = routeHash(S.place, p);
  if (location.hash !== hs) history.replaceState(null, '', location.pathname + location.search + hs);
}

/* ---------------- loading places ---------------- */
/* A place's file that doesn't arrive is asked for three times (a browser remembers a failed address, so each try has its
   own), then the place shows an error box. */
function loadPlace(id) {
  if (S.mods[id]) return Promise.resolve();
  if (S.loading[id]) return S.loading[id];
  S.failed[id] = false;
  S.loading[id] = (async () => {
    for (let n = 0; n < 3; n++) {
      if (n) await new Promise(r => setTimeout(r, n * 500));
      const again = n ? '?r=' + Date.now() : '';
      try {
        const m = await (id === 'kit' ? import('./ui/kit.js' + again) : import(`./places/${id}.js${again}`));
        S.mods[id] = m.default || m;
        return;
      } catch (err) { if (n === 2) { console.error(err); S.failed[id] = true; } }
    }
  })().finally(() => { delete S.loading[id]; });
  return S.loading[id];
}
async function retryPlace(id) {
  await loadPlace(id);
  // a file this place shares with another one may be what's missing: only a fresh page asks for that again
  if (S.failed[id] && navigator.onLine !== false) location.reload();
  rerender();
  return S.failed[id] ? { ok: false, message: 'It still didn’t load. Check your connection.' } : { ok: true };
}

/* ---------------- drawing ---------------- */
function titleOf(mod, ctx) {
  const t = mod && mod.title;
  return typeof t === 'function' ? t(ctx) : (t || placeInfo(S.place).label);
}

/* The one league switcher, under the title. A place that shows one league at a time says which (data-one-league on its
   root, data-league = the key): that one is marked and there is no "All leagues". */
function leagueBarFor(mod, body) {
  const v = S.view || {};
  const one = body instanceof Element && body.matches('[data-one-league]') ? body.getAttribute('data-league') : '';
  return leagueSwitcher({ leagues: leaguesOf(v), value: S.league || one, all: !one, needs: needsByLeague(v), onChange: k => setLeague(k) });
}

function renderPlace() {
  const mod = S.mods[S.place];
  const info = placeInfo(S.place);
  const wrapKey = 'place-' + S.place;
  if (!mod) {
    const id = S.place, bad = S.failed[id];
    if (!bad) loadPlace(id).then(() => rerender());
    return h('div', { class: 'place', key: wrapKey, data: { place: id } },
      h('header', { class: 'place-head', key: 'head' }, h('h1', { class: 'h1', tabindex: '-1' }, info.label)),
      bad ? errorBox({ key: 'failed', title: 'This page didn’t load.', text: 'One of the app’s files didn’t arrive. Check your connection, then try again.', alert: true, onRetry: () => retryPlace(id) })
        : h('div', { class: 'stack', key: 'loading' }, skeleton({ lines: 3 }), skeleton({ lines: 2 })));
  }
  const ctx = ctxFor(mod);
  let body;
  try {
    body = mod.render(ctx.view, ctx);
  } catch (err) {
    console.error(err);
    body = errorBox({ title: 'This part didn’t draw.', text: 'The rest of the app still works. Try again, or check another place.', onRetry: () => { rerender(); return { ok: true }; }, alert: true });
  }
  const hasH1 = body instanceof Element && !!body.querySelector('h1');
  const sub = mod.subtitle ? safe(() => mod.subtitle(ctx)) : null;
  const head = hasH1 ? null : h('header', { class: 'place-head', key: 'head' },
    h('div', { class: 'place-titles' }, h('h1', { class: 'h1', tabindex: '-1' }, titleOf(mod, ctx)), sub ? h('p', { class: 'place-sub' }, sub) : null));
  const own = sel => body instanceof Element && !!(body.matches(sel) || body.querySelector(sel));
  S.ownAlerts = own('.pl-alerts, [data-alerts]');
  const bar = (mod.leagues !== false && info.leagues) && !own('.league-bar, [data-league-picker]') ? leagueBarFor(mod, body) : null;
  // a place that draws its own header: the league switcher goes right under it
  const ownHead = !head && bar && body instanceof Element ? body.querySelector(':scope > header') : null;
  if (ownHead) ownHead.after(bar);
  return h('div', { class: 'place', key: wrapKey, data: { place: S.place } }, head, ownHead ? null : bar, h('div', { class: 'place-body', key: 'body' }, body));
}

function safe(fn) { try { return fn(); } catch (e) { return null; } }

function renderBanners() {
  const v = S.view || {};
  const st = S.source ? S.source.status() : {};
  const out = [];
  const f = v.fresh || {};
  if (S.view && st.offline) out.push(offlineBanner(v.ran ? when(v.ran) : ''));
  else if (f.level === 'stale') out.push(staleBanner({ title: tidyEnd(f.text), text: v.ran ? 'Scores and lineups may have changed since.' : '', onCheck: manualCheck }));
  else if (st.stale) out.push(staleBanner({ title: 'Couldn’t check for news.', text: v.ran ? `This is the copy from ${when(v.ran)}.` : '', onCheck: manualCheck }));
  for (const a of S.ownAlerts ? [] : (v.alerts || [])) {
    const can = canSend({ isPhone: !!S.source && S.source.kind === 'phone' }, a.action);
    out.push(banner({ key: 'alert-' + a.id, level: a.level, title: a.title, text: [a.text, can ? '' : macLine(a.action)].filter(Boolean).join(' '),
      action: can ? actionButton(a.action, { size: 'sm', primary: a.level === 'urgent' }) : null }));
  }
  return out;
}

const tidyEnd = s => (/[.!?]$/.test(s || '') ? s : (s || 'This may be out of date') + '.');

/* Is the bar along the top saying how old the data is? Then nothing else does. */
function freshBanner(v) {
  const st = S.source ? S.source.status() : {};
  return !!(st.offline || st.stale || (v.fresh && v.fresh.level === 'stale'));
}

/* The view as the places get it (see the top of this file). */
function tidy(v) {
  if (Array.isArray(v.leagues)) v.leagues = v.leagues.filter(l => l && typeof l === 'object');
  v.fresh = Object.assign({}, v.fresh, freshness(v.ran) || {});
  v.fresh.banner = freshBanner(v);
  if (S.source && S.source.kind === 'phone' && S.trades) v.trades = atLevel(S.trades, S.ui.fair);
  return Object.assign(v, stillOpen(v));
}
/* Tab into a text box: Safari's engine scrolls until the typing cursor shows, not the box, so part of it can stay under
   the bar along the bottom. This shows all of it (scroll-padding in base.css keeps it clear of the bars). */
function wholeField() {
  const e = document.activeElement;
  if (e && /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && e.closest('#main')) e.scrollIntoView({ block: 'nearest' });
}
/* Once a minute, and when the app comes back to the front: the age in words moves on by itself. */
function freshTick() {
  if (!S.view || S.locked || document.hidden) return;
  const now = () => JSON.stringify([S.view.fresh, counts(S.view)]);
  const was = now();
  tidy(S.view);
  if (now() !== was) rerender();
}

function counts(v) {
  const needs = (v.needs_you || []).length;  // the same number as on the list itself
  let offers = 0;
  for (const x of Object.values((v.trades && v.trades.by_league) || {})) offers += ((x && x.offers_in) || []).length;
  return { today: needs, trades: offers };
}

function freshBits(v) {
  const f = v.fresh || {};
  const crew = v.crew || {};
  const running = crew.state === 'running';
  const lv = running ? 'running' : (f.level || 'fresh');
  return { lv, text: running ? (crew.text || 'Your crew is checking…') : (f.text || ''), err: crew.state === 'error' ? crew.text : '' };
}

function renderShell() {
  const v = S.view || {};
  const c = counts(v);
  // nav: aria-current + badges (the links themselves are in index.html, so the first paint already has them)
  for (const a of document.querySelectorAll('[data-place-link]')) {
    const id = a.getAttribute('data-place-link');
    if (id === S.place) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    const b = a.querySelector('.nav-badge');
    const n = c[id] || 0;
    if (b) {
      b.hidden = !n;
      b.textContent = n ? String(n) : '';
      if (n) b.appendChild(h('span', { class: 'sr' }, id === 'trades' ? (n === 1 ? ' offer to you' : ' offers to you') : ' need you'));
    }
  }
  const fb = freshBits(v);
  for (const el of document.querySelectorAll('[data-fresh]')) {
    el.dataset.level = fb.lv;
    const t = el.querySelector('.fresh-t');
    const text = fb.text || (S.view && S.source && S.source.kind === 'stub' ? 'Sample data' : '');
    if (t) t.textContent = text;
    el.hidden = !text;  // nothing known yet: no dot either
  }
  for (const el of document.querySelectorAll('[data-version]')) el.textContent = v.version || '';
  for (const el of document.querySelectorAll('[data-check]')) {
    const running = (v.crew || {}).state === 'running';
    el.dataset.running = running ? '1' : '';
    const t = el.querySelector('.btn-t');
    const label = running ? 'Crew working…' : (S.source && S.source.kind === 'mac' ? 'Run the crew' : 'Check now');
    if (!el.dataset.state) { if (t) t.textContent = label; else el.setAttribute('aria-label', label); }
    if (fb.err || !t) el.title = fb.err || label; else el.removeAttribute('title');
  }
  morph($('#banners'), h('div', { id: 'banners', class: 'banners', role: 'region', aria: { label: 'Alerts' } }, renderBanners()));
  $('#banners').hidden = !$('#banners').childNodes.length;
  document.title = `${placeInfo(S.place).label} · Claude Fantasy`;
  document.documentElement.dataset.src = S.source ? S.source.kind : '';
  document.documentElement.dataset.ownFresh = freshBanner(v) || $('#main .pl-fresh, #main [data-fresh-line]') ? '1' : '';
}

let pendingFocus = false;
function rerender() {
  if (!S.view || S.locked) return;
  const main = $('#main');
  const y = window.scrollY;
  const back = keepFocus($('#app'));
  const next = renderPlace();
  const cur = main.firstElementChild;
  const samePlace = cur && cur.getAttribute('data-key') === next.getAttribute('data-key');
  if (samePlace) morph(cur, next);
  else { clear(main); main.appendChild(next); }
  renderShell();
  refreshSheets(ctxFor(S.mods[S.place]));
  if (samePlace && Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
  if (!samePlace) window.scrollTo(0, 0);
  if (pendingFocus && S.mods[S.place]) {  // a new place (once its module is in): focus its h1, like a page load
    pendingFocus = false;
    const h1 = main.querySelector('h1');
    if (h1) { if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
  }
  if (!openCount()) back();  // what had the keyboard is gone from the new data: the next thing has it
}

/* ---------------- routing ---------------- */
function onRoute(first) {
  const r = parseRoute(location.hash, first ? location.search : '');
  const hs = location.hash.replace(/^#\/?/, '');
  if (!first && !r.place && hs && !hs.includes('=')) { replaceHash(); return; }  // an address we don't know: stay here
  const place = r.place || (first ? S.ui.place : 'today') || 'today';
  const prev = S.place;
  S.place = (PLACES.some(p => p.id === place) || HIDDEN[place]) ? place : 'today';
  S.params = r.params;
  if ('league' in r.params) { S.league = r.params.league || ''; }
  delete S.params.league;
  if (S.league && S.view && !leaguesOf(S.view).some(l => l.key === S.league)) S.league = '';
  if (first) {
    // strip the notification query (?tab=&league=&moves=) like v3, keep the test switches (?src=, ?stub=…)
    const q = new URLSearchParams(location.search);
    let changed = false;
    for (const k of ['tab', 'league', 'moves', 'then']) if (q.has(k)) { q.delete(k); changed = true; }
    if (changed) history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  }
  replaceHash();
  saveUI();
  if (prev !== S.place) { pendingFocus = !first; closeAll(); }
  if (S.view) rerender(); else if (!S.locked) renderShell();  // no data yet: the title and the marked place are right already
}

/* ---------------- checking for news ---------------- */
async function manualCheck() {
  if (!S.source) return { ok: false };
  if (S.source.kind === 'mac') {
    // the Mac's button runs the crew now (v3 Refresh); the window pushes the new view when it's done
    S.asked = true;  // the window says how this one went
    const r = await act({ kind: 'refresh', args: {} });
    if (r && r.busy) return { ok: true, message: 'Your crew is already checking. It shows here when it’s done.' };
    return r;
  }
  const r = await S.source.refresh(true);
  rerender();
  if (r.locked) return { ok: true };
  const since = S.view && S.view.ran ? when(S.view.ran) : '';
  if (r.changed) return { ok: true, message: 'Updated' };
  if (r.failed) return { ok: false, message: S.source.status().offline ? `No connection: this is the copy from ${since}.` : 'Couldn’t check: no connection?' };
  return { ok: true, message: since ? `Up to date: nothing new since ${since}.` : 'Up to date: nothing new.' };
}

/* ---------------- the phone's lock ---------------- */
function showLock(message) {
  S.locked = true;
  closeAll();
  $('#app').hidden = true;
  const l = $('#lock');
  clear(l).appendChild(lockScreen({
    message, standalone: crypt.STANDALONE,
    onUnlock: async code => {
      const v = await S.source.unlockWith(code);
      hideLock();
      pendingFocus = true;
      gotView(v);
    },
  }));
  l.hidden = false;
  guard.ok();
  const f = l.querySelector('#code');
  if (f && !crypt.STANDALONE) setTimeout(() => f.focus(), 50);
}
function hideLock() {
  S.locked = false;
  clear($('#lock')).hidden = true;
  $('#app').hidden = false;
}
function lockNow() {
  if (S.source && S.source.lock) S.source.lock();
  S.view = null;
  showLock('');
}

/* ---------------- boot ---------------- */
function gotView(v) {
  const first = !S.view;
  const was = first ? '' : (S.view.crew || {}).state, now = (v.crew || {}).state;
  S.trades = (v.trades || {}).came || v.trades;  // as it came: this iPhone's own level is laid over it
  S.view = tidy(v);
  if (was === 'running' && now !== 'running') {
    if (!S.asked) toast(now === 'error' ? 'Your crew’s check stopped early.' : 'Your crew finished checking.', { level: now === 'error' ? 'warn' : 'info' });
    S.asked = false;
  }
  if (S.league && !leaguesOf(v).some(l => l.key === S.league)) {
    if (!first) toast('That league isn’t loaded right now. Showing all leagues.', { level: 'warn' });
    S.league = '';
  }
  document.documentElement.dataset.ready = '1';
  guard.ok();
  rerender();
}

/* A view the Mac window pushes. The source checks it (never an empty one) and hands it to gotView. */
function update(v) { if (S.source && S.source.receive) S.source.receive(v); }

function canReload() {
  if (openCount()) return false;
  const a = document.activeElement;
  if (a && a.matches && a.matches('input, textarea, select, [contenteditable]')) return false;
  if (document.querySelector('[data-dirty="1"]')) return false;
  if (document.querySelector('[data-state="busy"]')) return false;
  return true;
}

function keys(e) {
  if (S.locked || openCount() || !S.source || S.source.kind === 'phone') return;  // in a browser these keys are the browser's
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
  const p = PLACES.find(x => x.key === e.key);
  if (p) { e.preventDefault(); go(p.id, {}); return; }
  if (e.key === 'l' && placeInfo(S.place).leagues) {
    e.preventDefault();
    const l = leagueOrder();
    if (l) moveTo(l.order[(l.order.indexOf(l.at) + 1) % l.order.length]);
  }
}

function wireShell() {
  for (const s of document.querySelectorAll('[data-icon]')) s.replaceWith(icon(s.getAttribute('data-icon')));
  document.addEventListener('click', e => {
    const skip = e.target.closest && e.target.closest('a.skip');
    if (skip) {  // "Skip to content": to the page's own content, without touching the address (that's the place)
      e.preventDefault();
      const m = $(S.locked ? '#lockmain' : '#main');
      if (m) { m.focus({ preventScroll: true }); m.scrollIntoView({ block: 'start' }); }
      return;
    }
    // the active nav item, tapped again: back to the top (v3 phone)
    const a = e.target.closest && e.target.closest('[data-place-link]');
    if (a && a.getAttribute('data-place-link') === S.place && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    const link = e.target.closest && e.target.closest('a[href^="http"]');
    if (link && S.source && S.source.kind === 'mac') {  // the Mac window opens outside links in the browser
      e.preventDefault();
      if (canOpen(link.href)) act({ kind: 'open', args: { url: link.href } });
      else toast('That link isn’t one the app opens.', { level: 'warn' });
    }
  });
  for (const b of document.querySelectorAll('[data-check]')) {
    const small = b.getAttribute('data-check') === 'icon';  // the phone's top bar: the same button as pulling down
    const btn = ui.button({ label: 'Check now', icon: 'refresh', kind: 'quiet', size: small ? null : 'sm', iconOnly: small, once: false, waitText: 'Checking…', doneText: 'Checked',
      class: 'check-btn', data: { check: '1' }, onClick: manualCheck });
    b.replaceWith(btn);
  }
  document.addEventListener('keydown', keys);
  document.documentElement.style.overscrollBehaviorY = 'contain';  // Safari's own "pull to reload" would run on top of ours
  watchGestures({
    on: () => !!S.view && !S.locked && !openCount() && !!S.source && S.source.kind !== 'mac',
    leagues: leagueOrder, league: moveTo,
    check: async () => {
      const r = await manualCheck() || {};
      if (r.message) toast(r.message, { level: r.ok === false ? 'bad' : 'good' });
    },
  });
  document.addEventListener('keyup', e => { if (e.key === 'Tab') setTimeout(wholeField, 30); });
  window.addEventListener('hashchange', () => onRoute(false));
  const mq = matchMedia('(max-width: 47.99em)');
  S.narrow = mq.matches;
  const onMq = () => { S.narrow = mq.matches; rerender(); };
  if (mq.addEventListener) mq.addEventListener('change', onMq); else mq.addListener(onMq);
  watchTyping();
  watchDetails();
  watchTheme();
  setInterval(freshTick, 60000);
  document.addEventListener('visibilitychange', freshTick);
}

/* js/ui/boot-guard.js: it waits for a sign of life, then for something on screen, and starts the page again when neither comes. */
const guard = (typeof window !== 'undefined' && window.CF_BOOT) || { begin() {}, ok() {}, fail() {} };

async function boot() {
  guard.begin();  // the files are all here; from now on a slow answer is the data's, and the source has its own limits
  try { crypt.installManifest(); } catch (e) { console.error(e); }  // only the Home Screen icon's link
  S.ui = readUI();
  S.league = S.ui.league || '';
  wireShell();
  carried();
  window.CF = Object.assign(window.CF || {}, {
    update, go, act, toast, canReload, view: () => S.view, state: () => ({ place: S.place, league: S.league, params: S.params }),
    rerender, version: () => (S.view && S.view.version) || '',
  });
  // v3 window.py names, so an older window can still talk to the page
  window.cfStatus = s => { if (!S.view) return; S.view.crew = Object.assign({}, S.view.crew, { state: /^error/.test(s) ? 'error' : s === 'running' ? 'running' : 'idle', text: /^error/.test(s) ? s.replace(/^error:\s*/, '') : '' }); renderShell(); };
  window.cfReload = () => { if (S.source) S.source.refresh(false); };
  window.cfConnected = site => toast(`${site === 'yahoo' ? 'Yahoo' : 'ESPN'} connected`, { level: 'good' });

  const kind = await resolveKind();
  S.source = makeSource(kind);
  setActor(act);
  S.source.onUpdate(v => gotView(v));
  if (S.source.onStatus) S.source.onStatus(() => { if (S.view) { tidy(S.view); rerender(); } });
  if (S.source.onLocked) S.source.onLocked(msg => showLock(msg));
  if (kind === 'phone' && S.ui.at && Date.now() - S.ui.at > 3600e3) S.ui.place = 'today';  // back after a while: Today
  if (kind === 'phone' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
  onRoute(true);
  try {
    const v = await S.source.load();
    gotView(v);
    if (S.params.then && window.CF.then) window.CF.then(S.params.then);
  } catch (err) {
    const e = err instanceof SourceError ? err : new SourceError('error', (err && err.message) || '');
    if (kind === 'phone' && (e.code === 'locked' || e.code === 'nocrypto' || e.code === 'unreachable')) return showLock(e.said);
    if (S.view) return;  // a view was pushed in the meantime
    const main = $('#main');
    clear(main).appendChild(h('div', { class: 'place', key: 'place-error' },
      h('header', { class: 'place-head' }, h('h1', { class: 'h1', tabindex: '-1' }, placeInfo(S.place).label)),
      errorBox({ title: 'Your crew’s data didn’t load.', text: e.message, alert: true,
        action: e.code === 'noview' ? ui.button({ label: 'Check now', icon: 'refresh', size: 'sm', once: false, waitText: 'Checking…', onClick: manualCheck }) : null,
        onRetry: async () => { try { gotView(await S.source.load()); return { ok: true }; } catch (x) { return { ok: false, message: x.message }; } } })));
    guard.ok();
  }
}

if (typeof document !== 'undefined' && document.getElementById('main')) boot().catch(e => { console.error(e); guard.fail(); });
