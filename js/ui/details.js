/* The sheet a name opens: a player (where he is, this week, projected, what he is worth, his game, his injury) or a team
   (record, playoff odds, power, points). One component for every place: it is ctx.sheet with a render(), so it redraws
   itself when a newer view comes.

     playerSheet(ctx, league, p)   p: anything with an id (the rest of it is the fallback when the view no longer has him)
     teamSheet(ctx, league, id, name)
     toBuilder(ctx, {league, team, give, get, wish})  fills the trade builder, from any place   takeBuild() -> that, once

   Facts come from the view only: the lineup, the opponent's starters and the pickups, over trades.picker (every roster in
   the league by id, with each pro team's game once in picker.games). Nothing is worked out here. */
import { h } from './h.js';
import { button, linkButton } from './button.js';
import { stats } from './card.js';
import { num } from './fmt.js';

const opt = (o, k) => (o !== null && typeof o === 'object' && k in o ? o[k] : undefined);
const same = (a, b) => a != null && b != null && String(a) === String(b);
const has = x => x !== undefined && x !== null && x !== '';
const one = x => (has(x) ? num(x, 1) : '–');
const fill = (form, vals) => String(form || '').replace(/\{(\w+)\}/g, (m, k) => (k in vals ? String(vals[k]) : m));
const wordsOf = view => { const w = opt(view, 'words') || {}; return (k, plain) => opt(w, k) || plain; };
const leagueOf = (view, key) => (opt(view, 'leagues') || []).find(l => l.key === key) || null;
const tradesOf = (view, part, key) => opt(opt(opt(view, 'trades') || {}, part) || {}, key) || null;

/* Everybody in one league by id, worked out once per view. */
const seen = new WeakMap();
function everybody(view, key) {
  let byLeague = seen.get(view);
  if (!byLeague) seen.set(view, byLeague = {});
  if (byLeague[key]) return byLeague[key];
  const all = byLeague[key] = new Map();
  const put = (p, more) => {
    const id = p && opt(p, 'id');
    if (!has(id)) return;
    const was = all.get(String(id)) || {};
    const now = Object.assign(was, more);
    for (const k of ['name', 'pos', 'team', 'badge', 'status_text', 'proj', 'pts', 'rostered', 'trend', 'slot', 'starter', 'game', 'note']) {
      const v = opt(p, k);
      if (has(v) || (!(k in now) && v !== undefined)) now[k] = v;
    }
    all.set(String(id), now);
  };
  const pk = tradesOf(view, 'picker', key);
  const games = opt(pk, 'games') || {};
  for (const side of pk ? [pk.me, ...(pk.teams || [])] : []) {
    for (const p of side.players || []) put(p, { owner: side, mine: side === pk.me, ir: !!opt(p, 'on_ir'), week: opt(p, 'value'), per_game: opt(p, 'per_game'), game: opt(games, p.team) || null });
  }
  const l = leagueOf(view, key) || {};
  const lu = opt(l, 'lineup') || {};
  for (const p of [...(opt(lu, 'slots') || []).map(s => s.player), ...(opt(lu, 'bench') || []), ...(opt(lu, 'ir') || [])]) if (p) put(p, { mine: true, ir: !!p.ir, per_game: p.value });
  const them = (opt(l, 'matchup') || {}).them;
  for (const p of opt(opt(l, 'opp') || {}, 'roster') || []) put(p, Object.assign({ mine: false, per_game: p.value }, opt(all.get(String(p.id)), 'owner') ? {} : { owner: them }));
  for (const pu of opt(l, 'pickups') || []) {
    if (pu.drop) put(pu.drop, {});
    if (pu.add) put(pu.add, { free: true, waivers: !!opt(pu, 'waivers'), per_game: pu.add.value });
  }
  return all;
}

/* What the view knows about a player: the fields above, or null. */
export const findPlayer = (view, key, id) => everybody(view, key).get(String(id)) || null;

/* A team's lines in the standings, the power rankings and the builder. */
export function findTeam(view, key, id) {
  const l = leagueOf(view, key);
  const by = list => (list || []).find(t => same(opt(t, 'id'), id)) || null;
  const row = l && by(opt(l, 'standings')), power = l && by(opt(l, 'power'));
  const pk = tradesOf(view, 'picker', key), side = pk && by([pk.me, ...(pk.teams || [])]);
  if (!row && !power && !side) return null;
  return { row, power, mine: !!((row && row.mine) || (pk && side === pk.me)), name: (row || power || side).name,
    record: (row && row.record) || (side && side.record) || (power && power.record) || '' };
}

/* Can the builder take a trade with this team (or any, for my own player)? Not in a league whose trading is over. */
function canTrade(view, key, teamId) {
  const pk = tradesOf(view, 'picker', key), by = tradesOf(view, 'by_league', key);
  return !!pk && !!(pk.teams || []).length && !opt(by || {}, 'closed') && (teamId == null || pk.teams.some(t => same(t.id, teamId)));
}

/* ---------------- on to the trade builder ---------------- */
let asked = null;
export function toBuilder(ctx, g) {
  asked = g;
  const one = ctx.league && ctx.league !== 'all' && ctx.league !== g.league;  // "All leagues" stays picked: the builder has its own switch
  if (opt(ctx, 'place') === 'trades' && !one) ctx.rerender(); else ctx.go('trades', one ? { league: g.league } : {});
}
export function takeBuild() { const g = asked; asked = null; return g; }

/* ---------------- the two sheets ---------------- */
const line = (cls, ...kids) => h('p', { class: cls }, kids);
const tile = (label, value) => [label, value];

function playerBody(view, key, p) {
  const say = wordsOf(view);
  const x = Object.assign({}, p, findPlayer(view, key, p.id) || {});
  const owner = opt(x, 'owner');
  const starts = opt(x, 'starter') && opt(x, 'slot');
  const where = x.mine ? (x.ir ? say('dt_ir', 'Injured reserve') : starts ? fill(say('dt_starting', 'Starting at {slot}'), { slot: x.slot }) : say('dt_bench', 'On your bench'))
    : owner ? fill(say('dt_on_team', 'On {team}'), { team: owner.name }) : x.waivers ? say('dt_waivers', 'On waivers') : x.free ? say('dt_free', 'Free agent') : '';
  const rostered = opt(x, 'rostered'), week = opt(x, 'week'), game = opt(x, 'game');
  const pctOn = has(rostered) ? `${+rostered > 0 && +rostered < 1 ? '<1' : Math.round(+rostered)}%` : '';
  const perGame = tile(say('dt_per_game', 'Per game'), one(opt(x, 'per_game')));
  const tiles = x.free && !owner ? [perGame, tile(say('projected', 'Projected'), one(opt(x, 'proj'))), tile(say('dt_rostered', 'Rostered'), pctOn || '–')]
    : [tile(say('dt_week', 'This week'), one(opt(x, 'pts'))), tile(say('projected', 'Projected'), one(opt(x, 'proj'))),
      has(week) ? tile(say('dt_per_week', 'Per week'), one(week)) : perGame];
  const hurt = opt(x, 'badge') ? opt(x, 'status_text') || x.badge : '';
  const gone = /^(o|ir|susp|inj)/i.test(opt(x, 'badge') || '');
  const note = opt(x, 'note');
  return [
    line('dt-who', h('span', { class: 'slot' }, x.pos || '–'), ' ', [opt(x, 'team') === 'FA' ? say('dt_no_team', 'No pro team') : opt(x, 'team'), where].filter(Boolean).join(' · ')),
    stats(tiles),
    game && game.text ? line('dt-line', / /.test(game.text) && (opt(game, 'at') || opt(game, 'locked')) ? fill(opt(game, 'locked') ? say('dt_started', 'Game: {game} (started)') : say('dt_game', 'Game: {game}'), { game: game.text }) : game.text) : null,
    hurt ? line(['dt-line dt-hurt', gone ? 'bad' : 'warn'], hurt === x.badge ? hurt : `${hurt} (${x.badge})`) : null,
    note && note !== hurt ? line('dt-line', note) : null,
    pctOn && !(x.free && !owner) ? line('dt-line dt-quiet', fill(say('dt_pct', 'On a roster in {x} of leagues'), { x: pctOn })) : null,
  ];
}

export function playerSheet(ctx, key, p) {
  const view = ctx.view, say = wordsOf(view);
  const x = Object.assign({}, p, findPlayer(view, key, p.id) || {});
  const l = leagueOf(view, key);
  const owner = opt(x, 'owner');
  const ask = x.mine ? canTrade(view, key) : owner && canTrade(view, key, owner.id);
  const s = ctx.sheet({
    title: x.name || '', class: 'dt-sheet', size: 'sm', focusField: false, data: { kind: 'player', league: key, id: String(p.id) },
    ctx, render: c => playerBody(opt(c || {}, 'view') || view, key, p),
    actions: [
      ask ? button({ label: x.mine ? say('dt_give', 'What could he bring back?') : say('dt_get', 'What would it take to get him?'), kind: 'primary', run: false, onClick: () => {
        s.close();
        toBuilder(ctx, x.mine ? { league: key, team: '', give: [String(p.id)], get: [] } : { league: key, team: String(owner.id), give: [], get: [String(p.id)] });
      } }) : null,
      l && l.url ? linkButton({ label: l.open_text, href: l.url }) : null,
    ],
  });
  return s;
}

const odds = x => (!has(x) ? '–' : +x > 0 && +x < 1 ? '<1%' : +x > 99 && +x < 100 ? '>99%' : `${Math.round(+x)}%`);

function teamBody(view, key, id) {
  const say = wordsOf(view), t = findTeam(view, key, id), l = leagueOf(view, key);
  if (!t) return null;
  const row = t.row || {}, pw = t.power;
  const streak = opt(row, 'streak'), last3 = pw && opt(pw, 'last3');
  return [
    line('dt-who', [t.mine ? say('dt_your_team', 'Your team') : '', l ? l.name : ''].filter(Boolean).join(' · ')),
    stats([tile(say('dt_record', 'Record'), t.record || '–'), tile(say('col_playoffs', 'Playoffs'), odds(opt(row, 'playoffs_pct'))),
      tile(say('dt_power', 'Power'), pw && has(pw.power) ? String(pw.power) : '–'), streak ? tile(say('dt_streak', 'Streak'), streak) : null]),
    has(opt(row, 'pf')) && has(opt(row, 'pa')) ? line('dt-line', fill(say('dt_points', '{pf} points scored, {pa} against.'), { pf: num(row.pf, 0), pa: num(row.pa, 0) }),
      has(last3) ? ' ' + fill(say('dt_last3', 'Last 3 weeks: {x} a week.'), { x: num(last3, 0) }) : '') : null,
  ];
}

export function teamSheet(ctx, key, id, name) {
  const view = ctx.view, say = wordsOf(view), t = findTeam(view, key, id);
  const s = ctx.sheet({
    title: (t && t.name) || name || '', class: 'dt-sheet', size: 'sm', focusField: false, data: { kind: 'team', league: key, id: String(id) },
    ctx, render: c => teamBody(opt(c || {}, 'view') || view, key, id),
    actions: t && !t.mine && canTrade(view, key, id) ? [button({ label: say('dt_build', 'Build a trade with them'), kind: 'primary', run: false, onClick: () => {
      s.close();
      toBuilder(ctx, { league: key, team: String(id) });
    } })] : null,
  });
  return s;
}
