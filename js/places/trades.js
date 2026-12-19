// Trades: the fairness level, Cooper's ideas per league (Send / Not interested), offers sent to you (Accept / Decline /
// Counter) and the ones you sent, the trade builder (pick their team and players both sides, Check it -> Python, Send)
// and the AI front office builder (ask, its answers). No trade math here: every verdict and sentence is Python's
// (view.trades, words in view.words). Every card has one shape (view.py CARD); the builder fills Python's actions.
import { P, noLeagues } from "./today.js";
import { takeBuild } from "../ui/details.js";

const { el, sid, sportClass, leagueOf, leaguesFor, section, fold, moreButton, helpTip, sampleNote, skeleton, empty, errorBox, actBox, actionRow,
  actionButton, run, playerName, teamName, playerList, injury, verdict, segmented, leaguePicker, w, say, fill, opt, useWords, withPicks, timeText, byId, forget, showHere } = P;

export const id = "trades";
export const title = "Trades";
export const icon = "trades";

let MAX_SIDE = 4;        // players a side: Python's trades.max_side (4, kept from v3)
const SHOW = 3;          // ideas shown before "Show more"
const DESK_KEY = "cf-desk"; // the phone's old key; v4 writes {v:4, …} and ignores an older shape

/* ---------------------------------------------- the builder's desk, kept across re-renders and reloads ---------- */
const desks = {};        // league key -> {team, give:[ids], get:[ids], wish}
const checks = {};       // league key -> {sig, r} the last "Check it" answer, shown while the desk still matches it
const more = {};         // league key -> show every idea
const finds = {};        // league key -> what is typed in the builder's player search
let bLeague = null;      // the builder's league when the shell says "all"
let loaded = false;

function store() { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (e) { return null; } }
function load() {
  if (loaded) return;
  loaded = true;
  const s = store();
  if (!s) return;
  try {
    const d = JSON.parse(s.getItem(DESK_KEY) || "null");
    const ok = (x) => x && Array.isArray(x.give) && Array.isArray(x.get); // a damaged desk is dropped, not drawn
    if (d && d.v === 4 && d.leagues) for (const [k, x] of Object.entries(d.leagues)) if (ok(x)) desks[k] = { team: x.team || "", give: x.give, get: x.get, wish: String(x.wish || "") };
  } catch (e) { /* an old or broken desk is ignored */ }
}
function save() {
  const s = store();
  if (!s) return;
  try { s.setItem(DESK_KEY, JSON.stringify({ v: 4, leagues: desks })); } catch (e) { /* full or blocked */ }
}
export function deskOf(key) {
  load();
  if (!desks[key]) desks[key] = { team: "", give: [], get: [], wish: "" };
  return desks[key];
}
export function _reset() { for (const o of [desks, checks, more, finds, pending]) for (const k of Object.keys(o)) delete o[k]; bLeague = null; loaded = true; }
export function _load() { _reset(); loaded = false; load(); } // tests: read the saved desk again
const sig = (d) => JSON.stringify([d.team, [...d.give].sort(), [...d.get].sort()]);
const same = (a, b) => String(a) === String(b);

// A question the front office is still working on (a few minutes): its card stands first among the answers until the
// answer is there; one that failed says why and can be asked again. league key -> {text, busy, again}
const pending = {};
function askOffice(ctx, a, btn, key, rerender) {
  const mine = { q: opt(a.args, "wish") || "", text: "", busy: true };
  const ended = (r) => {
    if (pending[key] !== mine) return;
    if (r && r.ok !== false) delete pending[key];
    else Object.assign(mine, { busy: false, text: (r && opt(r, "said")) || w("answer_failed"), again: () => askOffice(ctx, a, null, key, rerender) });
    rerender();
  };
  return run(ctx, a, btn, { repeatable: true, late: ended, after: (r) => {
    if (r && opt(r, "pending")) { pending[key] = mine; rerender(); } else if (pending[key] && !pending[key].busy) { delete pending[key]; rerender(); }
  } });
}
function askedCard(key) {
  const x = pending[key];
  return x ? el("li", { class: "pl-trade k-asked", "data-id": "asked" },
    x.q ? el("p", { class: "pl-muted" }, el("span", { class: "label" }, w("you_asked")), " ", x.q) : null,
    x.busy ? el("p", { class: "pl-status st-working" }, el("span", { class: "pl-spin", "aria-hidden": "true" }), " ", w("ai_working")) : el("p", { class: "pl-need-x" }, x.text),
    x.again ? el("div", { class: "pl-acts" }, el("button", { type: "button", class: "btn quiet pl-btn", on: { click: x.again } }, el("span", { class: "pl-btn-l" }, w("try_again")))) : null) : null;
}

// Players who moved drop out of the desk (they are no longer on that roster).
function tidy(view, key) {
  const d = deskOf(key);
  const pk = ((view.trades || {}).picker || {})[key];
  if (!pk) return d;
  const mine = { players: (pk.me || {}).players || [] };
  const them = (pk.teams || []).find((t) => same(t.id, d.team));
  if (d.team && !them) { d.team = ""; d.get = []; }
  d.give = d.give.filter((id) => mine.players.some((p) => same(p.id, id)));
  d.get = them ? d.get.filter((id) => them.players.some((p) => same(p.id, id))) : [];
  return d;
}

// What a Counter, a Rework, "Put it in the builder" or a sheet's button asks for, on the builder's desk.
function fillDesk(g) {
  const d = deskOf(g.league);
  d.team = g.team != null ? String(g.team) : d.team;
  d.give = (g.give || []).slice(0, MAX_SIDE);
  d.get = (g.get || []).slice(0, MAX_SIDE);
  if (opt(g, "wish")) d.wish = g.wish; // Counter / Rework bring their own words for the front office
  save();
  forget(sid("builder", g.league));
  bLeague = g.league;
}

/* ---------------------------------------------- cards ------------------------------------------------------------ */
// What the deal does to each side's lineup, each in its own colour: up, down or the same.
function gains(x) {
  const one = (text, g) => (text ? el("span", { class: g > 0 ? "up" : g < 0 ? "down" : "flat" }, text) : null);
  const mine = one(opt(x, "my_gain_text") || opt(x, "gain_text"), opt(x, "my_gain"));
  const theirs = one(opt(x, "their_gain_text") || opt(x, "their_text"), opt(x, "their_gain"));
  return mine || theirs ? el("p", { class: "pl-gain" }, mine, " ", theirs) : null;
}
// "Woody Marks RB for Carnell Tate WR": the whole deal on one line.
function swapLine(t) {
  const side = (list) => (list.length ? list.map((p, i) => [i ? ", " : "", playerName(p, t.league), p.pos ? el("span", { class: "pl-muted" }, " " + p.pos) : null, p.badge ? [" ", injury(p)] : null]) : w("nobody"));
  return el("p", { class: "pl-swap" }, el("span", { class: "sr-only" }, w("you_give"), " "), el("span", {}, side(t.give)),
    el("span", { class: "pl-for" }, " ", say("swap_for", "for"), " "), el("span", { class: "sr-only" }, w("you_get"), " "), el("span", {}, side(t.get)));
}
// The reason, without the sentences that only repeat the two numbers above it.
function reason(t) {
  if (!t.why || !opt(t, "gain_text")) return t.why || "";
  const rest = (String(t.why).match(/[^.!?]+(?:\.\d+[^.!?]*)*[.!?]+/g) || [t.why]).map((x) => x.trim());
  return rest.map((x) => (!/\d (points )?a week\b/.test(x) ? x : /probably say no/.test(x) ? say("probably_no", "They’ll probably say no.") : "")).filter(Boolean).join(" ");
}
const ranOut = (t) => !!t.expires && t.expires.at != null && P.msOf(t.expires.at) <= Date.now();
function expiryLine(t) {
  const e = t.expires;
  if (!e) return null;
  const past = ranOut(t);
  return el("p", { class: ["pl-exp", past ? "past" : ""] }, past ? (e.expired_text || e.text) : e.text);
}

// One trade card: an idea, an offer in or sent, or a front-office answer. o.local handles the builder actions.
function tradeCard(ctx, t, o = {}) {
  const tid = sid(o.kind || "t", t.id);
  const idea = o.kind === "idea";
  const c = opt(t, "claude");
  // an idea keeps the short answer on the card and the reasons behind "Why"; everything else shows its words
  const why = [t.verdict && t.verdict.text ? el("p", { class: "pl-claude" }, t.verdict.text) : null,
    idea && c && opt(c, "why") && c.why !== (t.verdict && t.verdict.text) ? el("p", { class: "pl-need-x" }, c.why) : null, idea && c && opt(c, "risk") ? el("p", { class: "pl-need-x" }, c.risk) : null,
    idea && opt(t, "scouting") ? el("p", { class: "pl-need-x" }, t.scouting) : null,
    (t.lines || []).length ? el("ul", { class: "pl-plain" }, t.lines.map((x) => el("li", {}, x))) : null].filter(Boolean);
  const said = [opt(t, "advice"), t.text, reason(t)].filter(Boolean).join(" ");
  const players = (t.give || []).length || (t.get || []).length;
  return el("li", { class: ["pl-trade", o.kind ? "k-" + o.kind : ""], "data-id": t.id, id: sid("card", o.kind, t.id), tabindex: "-1", "aria-labelledby": tid },
    el("div", { class: "pl-trade-top" },
      el("p", { class: "pl-trade-t", id: tid }, t.team ? el("span", { class: "pl-muted" }, (o.kind === "sent" ? w("card_to") : o.kind === "in" ? w("card_from") : w("card_with")) + " ") : "",
        t.team ? teamName(t.team, t.league, t.team_id) : (t.headline || t.ask || "")),
      o.kind === "in" && ranOut(t) ? null : verdict(t.verdict)),
    t.headline && t.team && !(o.kind === "in" && ranOut(t)) ? el("p", { class: "pl-trade-h" }, t.headline) : null,
    t.ask ? el("p", { class: "pl-muted" }, el("span", { class: "label" }, w("you_asked")), " ", t.ask) : null,
    !players ? null : idea || o.kind === "sent" ? swapLine(t) : el("div", { class: "pl-sides" },
      el("div", {}, el("p", { class: "label pl-side-k" }, w("you_give")), playerList(t.give, w("you_give"), t.league) || el("p", { class: "pl-muted" }, w("nobody"))),
      el("div", {}, el("p", { class: "label pl-side-k" }, w("you_get")), playerList(t.get, w("you_get"), t.league) || el("p", { class: "pl-muted" }, w("nobody")))),
    gains(t),
    idea ? null : why,
    said ? el("p", { class: "pl-need-x" }, said) : null,
    t.chance_text || t.risk_text ? el("p", { class: "pl-muted" }, [t.chance_text, t.risk_text].filter(Boolean).join(" · ")) : null,
    t.changed_text ? el("p", { class: "pl-need-x" }, t.changed_text) : null,
    expiryLine(t),
    t.waits ? el("p", { class: "pl-need-x" }, t.waits) : null,
    t.at ? el("p", { class: "pl-muted pl-small" }, timeText(ctx, null, t.at)) : null,
    t.status === "working" ? el("p", { class: "pl-status st-working", role: "status" }, el("span", { class: "pl-spin", "aria-hidden": "true" }), " ", t.status_text || w("working")) :
      t.status_text ? el("p", { class: ["pl-status", "st-" + (t.status || "")] }, t.status_text) : null,
    idea && why.length ? fold({ class: "small", title: say("why", "Why") }, why) : null,
    // an offer that ran out can't be answered any more (by this clock: the saved view may be hours old)
    actionRow(ctx, o.kind === "in" && ranOut(t) ? t.actions.filter((a) => a.kind !== "offer" && a.kind !== "counter") : t.actions, { local: o.local }));
}

function cardList(ctx, items, o) {
  return el("ul", { class: "pl-list pl-trades", "aria-label": o.label }, o.first || null, items.map((t) => tradeCard(ctx, t, o)));
}

/* ---------------------------------------------- finding a player -------------------------------------------------- */
const plain = (t) => String(t || "").normalize("NFD").replace(/[^\p{L}\p{N} ]/gu, "").toLowerCase().trim();
// "kicker", "goalies", "RB": the players at a position
const POS = { quarterback: "QB", "running back": "RB", receiver: "WR", "wide receiver": "WR", "tight end": "TE", kicker: "K", defense: "DEF D/ST", goalie: "G", goaltender: "G",
  center: "C", "left wing": "LW", "right wing": "RW", defenseman: "D", defensemen: "D" };
const posOf = (q) => { const t = plain(q).replace(/s$/, ""); return POS[t] || (Object.values(POS).includes(t.toUpperCase()) && t.length > 1 ? t.toUpperCase() : ""); };
const hits = (players, q) => {
  const ws = plain(q).split(/\s+/).filter(Boolean);
  const pos = posOf(q).split(" ").filter(Boolean);
  const at = (p) => String(p.pos || "").split(/[,\s]+/).some((x) => pos.includes(x));
  return ws.length ? (players || []).filter((p) => { const n = plain(p.name).split(/\s+/); return ws.every((x) => n.some((y) => y.startsWith(x))) || at(p); }) : [];
};
// What the search box means: players to add, or a whole deal typed as "A and B for C". {deal} {players} or {miss}
export function search(pk, q) {
  const mine = (pk.me || {}).players || [];
  const half = String(q).split(/\s+for\s+/i);
  if (half.length === 2 && half.every((x) => x.trim())) {
    const names = half.map((x) => x.split(/\s*(?:,|&|\+|\band\b)\s*/i).filter((n) => n.trim()));
    const pick = (players, list) => { const got = list.map((n) => hits(players, n)); return got.every((g) => g.length === 1) ? got.map((g) => g[0]) : null; };
    for (const [g, r] of [[0, 1], [1, 0]]) { // "mine for theirs", or the other way round
      const give = pick(mine, names[g]);
      const teams = give ? (pk.teams || []).map((t) => ({ t, get: pick(t.players, names[r]) })).filter((x) => x.get) : [];
      if (teams.length === 1) return { deal: { team: teams[0].t, give, get: teams[0].get } };
    }
    return { miss: true };
  }
  if (plain(q).length < 2) return { players: [] };
  const out = [...hits(mine, q).map((p) => ({ p, side: "give" })),
    ...(pk.teams || []).flatMap((t) => hits(t.players, q).map((p) => ({ p, side: "get", team: t })))];
  return out.length ? { players: out.slice(0, 8) } : { miss: true };
}
// The answers under the search box. Tapping one puts him in the trade (a player from another team starts over with them).
function findList(key, pk, d, rerender) {
  const q = finds[key] || "";
  const r = q ? search(pk, q) : { players: [] };
  const go = (fn) => { fn(); finds[key] = ""; const b = byId(sid("b", key, "find")); if (b) { b.value = ""; forget(b); } save(); rerender(sid("b", key, "find")); };
  const item = (label, sub, fn) => el("li", {}, el("button", { type: "button", class: "pl-find-b", on: { click: () => go(fn) } },
    el("span", {}, label), el("span", { class: "pl-muted" }, sub)));
  const kids = r.deal ? [item(`${r.deal.give.map((p) => p.name).join(", ")} ${say("swap_for", "for")} ${r.deal.get.map((p) => p.name).join(", ")}`, r.deal.team.name, () => {
    d.team = String(r.deal.team.id); d.give = r.deal.give.map((p) => p.id).slice(0, MAX_SIDE); d.get = r.deal.get.map((p) => p.id).slice(0, MAX_SIDE);
  })] : (r.players || []).map(({ p, side, team }) => item(`${side === "give" ? w("you_give") : w("you_get")}: ${p.name}`, [p.pos, p.team, team ? team.name : ""].filter(Boolean).join(" · "), () => {
    if (team && !same(team.id, d.team)) { d.team = String(team.id); d.get = []; }
    if (d[side].length < MAX_SIDE && !d[side].some((x) => same(x, p.id))) d[side].push(p.id);
  }));
  return el("div", { class: "pl-find-r", id: sid("b", key, "found"), "aria-live": "polite" },
    kids.length ? el("ul", { class: "pl-find" }, kids) : null,
    r.miss ? el("p", { class: "pl-muted pl-small" }, w("no_player")) : null);
}
function findBox(key, pk, d, rerender) {
  const fid = sid("b", key, "find");
  const box = el("input", { type: "search", id: fid, class: "pl-text", autocomplete: "off", placeholder: say("find_player_eg", "A name, or “A and B for C”"), on: {
    input: (ev) => { finds[key] = ev.currentTarget.value; const old = byId(sid("b", key, "found")); if (old) old.replaceWith(findList(key, pk, d, rerender)); },
    keydown: (ev) => { if (ev.key === "Enter") { ev.preventDefault(); const r = byId(sid("b", key, "found")); const b = r && r.querySelector("button"); if (b) b.click(); } },
  } });
  box.value = finds[key] || "";
  return el("div", { class: "pl-field" }, el("label", { for: fid, class: "label" }, say("find_player", "Find a player")), box, findList(key, pk, d, rerender));
}

/* ---------------------------------------------- the builder ------------------------------------------------------ */
function rosterBox(ctx, key, side, players, d, rerender) {
  const chosen = d[side];
  const full = chosen.length >= MAX_SIDE;
  const legend = side === "give" ? w("you_give") : w("you_get");
  const lid = sid("b", key, side);
  return el("fieldset", { class: "pl-pickbox", "aria-describedby": sid("b", key, side, "n") },
    el("legend", { class: "label", id: lid }, legend),
    el("p", { class: "pl-muted pl-small", id: sid("b", key, side, "n") }, fill(w("picked_n"), { n: chosen.length, max: MAX_SIDE })),
    chosen.length ? el("ul", { class: "pl-picked" }, players.filter((p) => chosen.some((x) => same(x, p.id))).map((p) => el("li", {},
      el("button", { type: "button", class: "pl-pick-x", key: "x:" + p.id, "aria-label": fill(say("take_out", "Take out {x}"), { x: p.name }), on: { click: () => {
        d[side] = d[side].filter((x) => !same(x, p.id)); forget(sid("b", key, side, p.id)); save(); rerender(sid("b", key, side, p.id));
      } } }, p.name, el("span", { "aria-hidden": "true" }, " ×"))))) : null,
    players.length ? el("ul", { class: "pl-checks" }, players.map((p) => {
      const on = chosen.some((x) => same(x, p.id));
      const cid = sid("b", key, side, p.id);
      const box = el("input", { type: "checkbox", id: cid, checked: on, disabled: !on && full, on: { change: (ev) => {
        const b = ev.currentTarget;
        if (b.checked) { if (d[side].length < MAX_SIDE) d[side].push(p.id); else b.checked = false; }
        else d[side] = d[side].filter((x) => !same(x, p.id));
        forget(b); // the desk holds the pick, so a later Clear can empty the box
        save();
        rerender(cid);
      } } });
      return el("li", {}, box, el("label", { for: cid },
        el("span", { class: "pl-name" }, p.name), el("span", { class: "pl-muted" }, ` ${[p.pos, p.team].filter(Boolean).join(" · ")}`),
        p.badge ? [" ", injury(p)] : null));
    })) : el("p", { class: "pl-muted" }, side === "get" ? w("pick_team_first") : w("no_players")));
}

// The checked trade's own sentences (engine.trades.describe: the same ones an idea card shows).
function dealFacts(x) {
  if (!x) return null;
  const line = (...ks) => ks.map((k) => opt(x, k)).filter(Boolean).join(" · ");
  const more = [opt(x, "level_text"), opt(x, "drop_text"), ...(opt(x, "risks") || [])].filter(Boolean);
  return [
    gains(x),
    opt(x, "call_why") ? el("p", { class: "pl-need-x" }, x.call_why) : null,
    more.length ? el("ul", { class: "pl-plain" }, more.map((t) => el("li", {}, t))) : null,
    line("chance_text", "risk_text") ? el("p", { class: "pl-muted" }, line("chance_text", "risk_text")) : null,
  ];
}
// Cooper's small changes that would make it work (a player added or asked for), each with what it does to both lineups.
function tweakList(list) {
  if (!list.length) return null;
  return el("div", { class: "pl-sub" }, el("h3", { class: "pl-h label" }, w("tweaks")),
    el("ul", { class: "pl-plain" }, list.map((t) => el("li", {}, el("span", { class: "pl-set-l" }, t.label), " ",
      ["my_gain_text", "their_gain_text", "chance_text"].map((k) => opt(t.deal, k)).filter(Boolean).join(" · ")))));
}

function builder(ctx, view, key, rerender) {
  const tr = view.trades || {};
  const pk = (tr.picker || {})[key];
  const l = leagueOf(view, key);
  const d = tidy(view, key);
  const wrap = el("div", { class: "pl-builder", id: sid("builder", key) });
  if (!pk) { wrap.appendChild(empty(ctx, w("cant_build_title"), (l && l.error) || w("cant_build_text"))); return wrap; }
  MAX_SIDE = pk.max_side || tr.max_side || MAX_SIDE;
  const mine = pk.me || {};
  const others = pk.teams || [];
  const them = others.find((t) => same(t.id, d.team));

  const selId = sid("b", key, "team");
  const sel = el("select", { id: selId, class: "pl-select", on: { change: (ev) => {
    d.team = ev.currentTarget.value; d.get = []; forget(ev.currentTarget); save(); rerender(selId);
  } } },
    el("option", { value: "" }, w("pick_team")),
    others.map((t) => el("option", { value: t.id, selected: same(t.id, d.team) }, t.record ? `${t.name} (${t.record})` : t.name)));
  wrap.appendChild(findBox(key, pk, d, rerender));
  wrap.appendChild(el("div", { class: "pl-field" }, el("label", { for: selId, class: "label" }, w("trade_with")), sel));
  wrap.appendChild(el("div", { class: "pl-sides pl-pick-sides" },
    rosterBox(ctx, key, "give", mine.players || [], d, rerender),
    rosterBox(ctx, key, "get", them ? them.players || [] : [], d, rerender)));

  const wid = sid("b", key, "wish");
  const ready = d.team && (d.give.length || d.get.length);
  const args = { league: key, team: d.team, give: [...d.give], get: [...d.get] };
  const live = el("div", { class: "pl-result", "aria-live": "polite", id: sid("b", key, "result") });
  const c = checks[key];
  if (c && c.sig === sig(d) && c.r) {
    const r = c.r;
    live.appendChild(el("div", { class: "pl-card pl-check-r" },
      el("div", { class: "pl-trade-top" }, el("p", { class: "pl-need-t" }, opt(r, "title") || opt(r, "headline") || w("checked")), verdict(opt(r, "verdict"))),
      dealFacts(opt(r, "deal")),
      opt(r, "text") || opt(r, "said") ? el("p", {}, opt(r, "text") || opt(r, "said")) : null,
      tweakList(opt(r, "tweaks") || []),
      (opt(r, "lines") || []).length ? el("ul", { class: "pl-plain" }, r.lines.map((t) => el("li", {}, t))) : null,
      actionRow(ctx, opt(r, "actions") || (opt(r, "action") ? [r.action] : []))));
  }
  // The Mac checks it first (Python's verdict, with Send on the answer). The phone sends it as a crew command, and the
  // crew checks it again before it goes to ESPN.
  const viaPhone = !!(ctx && ctx.isPhone);
  const mainA = (viaPhone ? opt(tr, "send_action") : opt(tr, "check_action")) || { kind: "check_trade", label: say("check_it", "Check it") };
  const clear = el("button", { type: "button", class: "btn quiet pl-btn", on: { click: () => {
    d.give = []; d.get = []; d.wish = ""; delete checks[key]; finds[key] = "";
    const wl = byId(wid); if (wl) wl.value = "";
    forget(sid("builder", key)); save(); rerender(selId);
  } } }, el("span", { class: "pl-btn-l" }, w("clear")));
  const checkBtn = ready && !(viaPhone && !(d.give.length && d.get.length)) ? actionButton(ctx, withPicks(mainA, args), viaPhone ? { kind: "primary" } : { kind: "primary", repeatable: true, quietOk: true,
    after: (r) => { if (r && r.ok !== false) { checks[key] = { sig: sig(d), r }; rerender(sid("b", key, "result")); } } })
    : el("button", { type: "button", class: "btn primary pl-btn", "aria-disabled": "true", "aria-describedby": sid("b", key, "hint") },
      el("span", { class: "pl-btn-l" }, mainA.label));
  wrap.appendChild(actBox(sid("b", key, "go"), checkBtn, clear));
  if (!ready) wrap.appendChild(el("p", { class: "pl-muted pl-small", id: sid("b", key, "hint") }, w("check_hint")));
  wrap.appendChild(live);

  // the AI front office: a wish in words, with or without picks
  const askA = opt(tr, "ai_action");
  if (!askA) return wrap;
  const max = opt(tr, "ai_max") || 300;
  const lettersId = sid("b", key, "wish-n");
  const askId = sid("b", key, "ask");
  const wish = el("textarea", { id: wid, class: "pl-text", maxlength: String(max), rows: "3", "aria-describedby": lettersId, on: {
    input: (ev) => {
      d.wish = ev.currentTarget.value.slice(0, max);
      const n = byId(lettersId); if (n) n.textContent = fill(w("letters_left"), { n: max - d.wish.length });
      save();
    },
    keydown: (ev) => { if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); const b = byId(askId); if (b) b.click(); } },
  } });
  wish.value = d.wish || "";
  const left = el("p", { class: "pl-muted pl-small", id: lettersId }, fill(w("letters_left"), { n: max - (d.wish || "").length }));
  const ask = el("button", { type: "button", class: "btn pl-btn", id: askId, on: { click: (ev) => {
    const b = ev.currentTarget;
    if (b.getAttribute("aria-disabled") === "true") return;
    if (!(d.wish || "").trim() && !ready) { const x = byId(wid); if (x) x.focus(); return; }
    // rq: this ask's own id, so the phone's GitHub command and its answer find each other
    const rq = (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(0, 16);
    const a = withPicks(askA, Object.assign({}, args, { rq, wish: (d.wish || "").trim(), fair: tr.fairness }));
    // the button shows busy/done through the shared runner; a repeated ask is a new action (the wish is in args)
    b.setAttribute("data-akey", P.actionKey(a));
    b.__label = askA.label;
    askOffice(ctx, a, b, key, rerender);
  } } }, el("span", { class: "pl-btn-l" }, askA.label));
  if (pending[key] && pending[key].busy) ask.setAttribute("aria-disabled", "true"); // one question a league at a time
  wrap.appendChild(el("div", { class: "pl-ask" },
    el("h3", { class: "pl-h label", id: sid("b", key, "ai-h") }, w("ask_office")),
    el("div", { class: "pl-field" }, el("label", { for: wid }, w("wish_label")), wish, left),
    actBox(sid("b", key, "ask-go"), ask)));
  return wrap;
}

/* ---------------------------------------------- the place -------------------------------------------------------- */
export function render(view, ctx) {
  useWords(view, ctx);
  const root = el("div", { class: "pl pl-at-trades", "data-place": "trades" });
  const head = el("header", { class: "pl-head" }, el("h1", { class: "pl-h1", id: "pl-h1-trades", tabindex: "-1" }, w("trades_h1") || title), sampleNote(view));
  root.appendChild(head);
  if (!view) { root.appendChild(skeleton(ctx, 6)); return root; }
  const tr = opt(view, "trades");
  if (tr === undefined) { root.appendChild(skeleton(ctx, 6)); return root; }
  if (!tr || tr.error) { root.appendChild(errorBox(ctx, (tr && tr.error) || w("problem"))); return root; }

  const rerender = (focusId) => {
    if (ctx && typeof ctx.rerender === "function") { ctx.rerender(focusId); return; }
    const fresh = render(view, ctx);
    root.replaceWith(fresh);
    const f = focusId && fresh.querySelector ? fresh.querySelector("#" + focusId) : null;
    if (f && f.focus) f.focus();
  };
  // Asked for on another page, or by a sheet: the desk is filled now, and the keyboard goes to it once the page is drawn.
  const asked = takeBuild();
  if (asked && asked.league) {
    fillDesk(asked);
    setTimeout(() => showHere(ctx, sid("builder", asked.league, "h"), say("in_builder", "It’s in the trade builder.")), 0);
  }
  // Counter / Rework / Put it in the builder: fill the desk, then go to it.
  const local = (a) => {
    if (!/^(counter|rework|load_builder)$/.test(a.kind)) return false;
    const g = a.args || {};
    let key = g.league, team = g.team, give = g.give, get = g.get;
    if (g.id && (!give || !get)) {
      for (const [k, b] of Object.entries(tr.by_league || {})) {
        const o = [...(b.offers_in || []), ...(b.offers_sent || [])].find((x) => same(x.id, g.id));
        if (o) {
          key = k; give = (o.give || []).map((p) => p.id); get = (o.get || []).map((p) => p.id);
          team = o.team_id;
        }
      }
    }
    if (!key) return true;
    fillDesk({ league: key, team, give, get, wish: opt(g, "wish") });
    if (ctx && ctx.league && ctx.league !== "all" && ctx.league !== key && ctx.go) ctx.go("trades", { league: key });
    rerender(sid("builder", key, "h"));
    showHere(ctx, sid("builder", key, "h"), say("in_builder", "It’s in the trade builder."));
    return true;
  };

  const main = el("div", { class: "pl-tr-main" });
  const grid = el("div", { class: "pl-tr" }, main);
  root.appendChild(grid);
  const ls = leaguesFor(view, ctx);
  const by = tr.by_league || {};
  const shutOf = (k) => opt(by[k] || {}, "closed") || "";
  const levels = ls.every((l) => shutOf(l.key)) ? [] : tr.levels || []; // no trades left to be fair about
  // the phone can't change the level (no crew command for it): it says which one is on
  if (levels.length && !P.canSend(ctx, opt(tr, "fair_action"))) {
    const cur = levels.find((v) => v.key === tr.fairness) || {};
    main.appendChild(el("div", { class: "pl-card pl-fair" }, section({ title: w("fair_title"), id: "pl-fair-h" },
      el("p", {}, el("span", { class: "pl-word label" }, cur.label || ""), " ", cur.hint || ""),
      el("p", { class: "pl-muted pl-small" }, say("fair_on_mac", "Change it on your Mac, at the top of Trades.")))));
  } else if (levels.length) {
    const cur = levels.find((v) => v.key === tr.fairness) || {};
    const hint = el("p", { class: "pl-muted pl-small", id: "pl-fair-hint" }, cur.hint || "");
    main.appendChild(el("div", { class: "pl-card pl-fair" }, section({ title: w("fair_title"), id: "pl-fair-h" },
      segmented(ctx, { label: w("fair_label"), name: "pl-fair", value: tr.fairness,
        options: levels.map((v) => ({ value: v.key, label: v.label, hint: v.hint })),
        onChange: async (v) => {
          const lv = levels.find((x) => x.key === v) || {};
          const tell = (t) => { const n = byId("pl-fair-hint"); if (n) n.textContent = t || ""; };
          tell(lv.hint);
          const r = await run(ctx, Object.assign(withPicks(tr.fair_action, { level: v }), { label: lv.label }), null, { repeatable: true });
          if (r && r.ok === false) { tell(cur.hint); return false; }
          return true;
        } }),
      hint)));
  }

  for (const l of ls) {
    const b = Object.assign({ offers_in: [], ideas: [], offers_sent: [], error: null, empty_text: "" }, by[l.key] || {});
    const lid = sid("tr", l.key);
    const box = el("section", { class: ["pl-league", sportClass(l.sport)], "aria-labelledby": lid },
      el("h2", { class: "pl-h2", id: lid }, el("span", { class: "dot", "aria-hidden": "true" }), l.name));
    const inn = b.offers_in || [];
    if (inn.length) box.appendChild(el("div", { class: "pl-card" }, section({ title: w("offers_in"), level: 3, id: sid("in", l.key), count: inn.length, countWord: w("offers_word") },
      cardList(ctx, inn, { kind: "in", label: w("offers_in"), local }))));
    const shut = opt(b, "closed"); // "The trade deadline has passed…": said once, and nothing here invites a trade
    const ideas = b.ideas || [];
    const shown = more[l.key] ? ideas : ideas.slice(0, SHOW);
    const moreBtn = shown.length < ideas.length ? moreButton(ctx, { id: sid("ideas-more", l.key), n: ideas.length - SHOW, rerender, focus: sid("card", "idea", ideas[SHOW].id),
      show: () => { more[l.key] = true; } }) : null;
    box.appendChild(el("div", { class: "pl-card" }, section({ title: w("ideas"), level: 3, id: sid("ideas", l.key), count: ideas.length, help: shut ? null : helpTip(ctx, view, "accept"), countWord: w("ideas_word"), meta: shut ? null : w("ideas_meta") },
      b.error ? errorBox(ctx, b.error)
        : !ideas.length ? empty(ctx, shut ? w("closed_title") : w("no_ideas_title"), shut || b.empty_text)
          : cardList(ctx, shown, { kind: "idea", label: w("ideas_label"), local }), moreBtn)));
    const sent = b.offers_sent || [];
    if (sent.length) box.appendChild(el("div", { class: "pl-card" }, section({ title: w("offers_sent"), level: 3, id: sid("sent", l.key), count: sent.length, countWord: w("offers_word") },
      cardList(ctx, sent, { kind: "sent", label: w("offers_sent_label"), local }))));
    main.appendChild(box);
  }
  if (!ls.length) main.appendChild(noLeagues(ctx, view));

  // the builder: one league at a time
  const ks = Object.keys(tr.picker || {}).sort((a, b) => !!shutOf(a) - !!shutOf(b)); // a league that can still trade first
  let key = ctx && ctx.league && ctx.league !== "all" ? ctx.league : (bLeague && ks.includes(bLeague) ? bLeague : ks[0]);
  if (key) {
    const l = leagueOf(view, key);
    const bh = sid("builder", key, "h");
    const lp = ctx && ctx.league && ctx.league !== "all" ? null
      : leaguePicker(ctx, view, key, (v) => { bLeague = v; rerender("pl-build-league"); }, w("build_in"), "pl-build-league");
    const sec = el("section", { class: ["pl-card pl-build", l ? sportClass(l.sport) : ""], "aria-labelledby": bh },
      el("div", { class: "pl-sec-h" }, el("h2", { class: "pl-h label", id: bh, tabindex: "-1" }, w("build_title")),
        l && !lp ? el("span", { class: "pl-sec-meta" }, l.name) : null), lp);
    const shut = shutOf(key), can = !shut && !!(tr.picker || {})[key];
    // one league, trading over: its own card above has said so already
    sec.appendChild(shut ? empty(ctx, w("closed_title"), shut) : builder(ctx, view, key, rerender));
    const answers = (tr.ai || []).filter((a) => !a.league || a.league === key);
    if (!shut || answers.length) sec.appendChild(section({ title: w("answers"), level: 3, id: sid("ai", key), count: answers.length, countWord: w("answers_word") },
      answers.length || pending[key] ? cardList(ctx, answers, { kind: "ai", label: w("answers"), local, first: askedCard(key) })
        : empty(ctx, w("no_answers_title"), w("no_answers_text"))));
    if (!shut || lp || answers.length) grid.appendChild(sec);
    // side by side with the ideas when there is room; this button is the way down to it when there isn't
    if (can) head.appendChild(el("div", { class: "pl-acts pl-head-go" }, el("button", { type: "button", class: "btn primary pl-btn", on: { click: () => showHere(ctx, bh) } },
      el("span", { class: "pl-btn-l" }, w("build_title")))));
  }
  return root;
}

export default { id, title, icon, render };
