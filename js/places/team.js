// Team: one league at a time. The score, the lineup by slot with each slot's state, the pre-lock check, autopilot's
// moves (Apply), bench and IR, the other lineup, what to check, Riley's pickups, standings / power and the scoreboard.
// Every word comes from Python (view.words and the league's own *_text fields); this file lays them out.
import { P, noLeagues } from "./today.js";

const { el, sid, sportClass, toneOf, levelWord, num, pct, pctText, leagueOf, section, fold, helpTip, sampleNote, skeleton, empty, errorBox,
  listOr, actionRow, playerName, teamName, injury, pill, segmented, w, say, opt, fill, useWords } = P;

export const id = "team";
export const title = "Team";
export const icon = "team";

const table = {}; // league key -> "power": the Standings card shows power rankings

// The league on this page: the one picked in the shell's league bar, or the first one with a lineup ("All leagues").
export function pickLeague(view, ctx) {
  const ls = (view && view.leagues) || [];
  if (ctx && ctx.league && ctx.league !== "all" && ls.some((l) => l.key === ctx.league)) return ctx.league;
  return (ls.find((l) => l.lineup) || ls[0] || {}).key || null;
}

// "Tyler Loop is taking a bench spot" beside Tyler Loop's name says the name once.
const ownNote = (p) => (p.note && String(p.note).startsWith(p.name + " is ") ? P.cap(String(p.note).substring(p.name.length + 4)) : p.note);
function meta(p, said) { // said: the note the row already shows on its own line
  return [p.pos, p.team, p.game && p.game.text, p.note !== said && ownNote(p)].filter(Boolean).join(" · ");
}

function slotRow(s, key) {
  const p = s.player;
  const st = s.state || (p ? "ok" : "empty");
  const word = s.note || s.state_text || "";
  const line = p ? meta(p, st !== "ok" ? word : "") : "";
  return el("li", { class: ["pl-slot", "st-" + st], "data-slot": s.slot },
    el("span", { class: "pl-slot-k label" }, s.slot),
    el("div", { class: "pl-slot-p" },
      p ? el("p", { class: "pl-slot-n" }, playerName(p, key),
        injury(p),
        p.game && opt(p.game, "locked") && st !== "locked" ? el("span", { class: "pl-tag label" }, w("locked")) : null)
        : el("p", { class: "pl-slot-n pl-muted" }, w("nobody_here")),
      line ? el("p", { class: "pl-slot-m" }, line) : null,
      word && st !== "ok" && !(st === "doubt" && p && p.badge) ? el("p", { class: ["pl-slot-w", "st-" + st] }, el("span", { class: "pl-ico", "aria-hidden": "true" }, st === "locked" ? "•" : "!"), " ", word) : null),
    el("span", { class: ["pl-slot-pts num", p && p.pts == null ? "proj" : ""] }, p ? (p.pts != null ? num(p.pts) : num(p.proj)) : "0.0",
      el("span", { class: "sr-only" }, " " + (p && p.pts != null ? w("points") : w("projected_sr")))));
}

// The small word over a column of numbers.
const colHead = (text) => el("p", { class: "pl-col-h label", "aria-hidden": "true" }, text);

function playerRows(list, label, key) {
  return el("ul", { class: "pl-list pl-roster", "aria-label": label }, list.map((p) =>
    el("li", { class: "pl-prow" },
      el("div", {}, el("p", { class: "pl-slot-n" }, playerName(p, key),
        injury(p)),
      meta(p) ? el("p", { class: "pl-slot-m" }, meta(p)) : null),
      el("span", { class: "pl-slot-pts num proj" }, num(p.proj), el("span", { class: "sr-only" }, " " + w("projected_sr"))))));
}

function checkLine(ctx, lu) {
  const c = lu.check;
  if (!c) return null;
  const lock = c.next_lock && (c.next_lock.at == null || !(P.msOf(c.next_lock.at) <= Date.now())) ? c.next_lock.text : null;
  // "Checked" is the label, so a sentence that starts with it doesn't say it twice
  const said = String(c.text || "").startsWith(c.word + " ") ? c.text.replace(c.word + " ", "") : c.text || "";
  return el("p", { class: ["pl-check", c.ok ? "ok" : "bad"] },
    el("span", { class: "pl-word label" }, c.word), " ", said, lock ? ` ${lock}.` : "");
}

function autopilotCard(ctx, l, lu) {
  const a = lu.autopilot;
  if (!a) return null;
  const tid = sid("ap", l.key);
  const moves = a.swaps || [];
  return el("section", { class: "pl-card pl-ap", "aria-labelledby": tid },
    el("div", { class: "pl-sec-h" }, el("h3", { class: "pl-h label", id: tid }, w("autopilot")),
      pill(a.mode_text, "muted")),
    a.text ? el("p", {}, a.text) : null,
    a.note ? el("p", { class: "pl-muted" }, a.note) : null,
    moves.length ? el("ul", { class: "pl-moves", "aria-label": w("suggested_moves") }, moves.map((m) =>
      el("li", {},
        m.slot ? el("span", { class: "pl-slot-k label" }, m.slot) : null,
        m.in ? el("span", { class: "pl-in" }, el("span", { class: "label" }, w("move_in")), " ", playerName(m.in, l.key)) : null,
        m.out ? el("span", { class: "pl-out" }, el("span", { class: "label" }, w("move_out")), " ", playerName(m.out, l.key)) : null))) : null,
    a.gain_text ? el("p", { class: "pl-gain" }, a.gain_text) : null,
    a.holes_text ? el("p", { class: "pl-muted" }, a.holes_text) : null,
    a.action ? actionRow(ctx, [Object.assign({ primary: true }, a.action)]) : null);
}

function pickupItem(ctx, pk, key) {
  const facts = (p) => (p && opt(p, "facts") ? el("p", { class: "pl-facts" }, p.facts) : null);
  const tid = sid("pk", pk.id);
  const c = pk.claude;
  return el("li", { class: ["pl-pick", pk.fills_empty ? "fills" : ""], "data-id": pk.id, "aria-labelledby": tid },
    el("p", { class: "pl-need-k label" }, [pk.tag, pk.fills_empty ? w("fills_empty") : ""].filter(Boolean).join(" · ")),
    el("p", { class: "pl-need-t", id: tid },
      el("span", { class: "label pl-add" }, w("add")), " ", playerName(pk.add, key),
      pk.add && pk.add.pos ? el("span", { class: "pl-muted" }, ` ${[pk.add.pos, pk.add.team].filter(Boolean).join(" · ")}`) : null),
    opt(pk, "doubt") ? el("p", { class: "pl-doubt" }, pk.doubt) : null,
    facts(pk.add),
    pk.drop ? el("p", { class: "pl-drop" }, el("span", { class: "label" }, w("drop")), " ", playerName(pk.drop, key),
      pk.drop.pos ? el("span", { class: "pl-muted" }, ` ${[pk.drop.pos, pk.drop.team].filter(Boolean).join(" · ")}`) : null) : null,
    facts(pk.drop),
    pk.gain_text ? el("p", { class: "pl-gain" }, pk.gain_text) : null,
    pk.why ? el("p", { class: "pl-need-x" }, P.cap(pk.why)) : null,
    P.claudeLine(c, opt(c, "risk")),
    pk.waits ? el("p", { class: "pl-need-x" }, pk.waits) : null,
    pk.status_text ? el("p", { class: ["pl-status", "st-" + (pk.status || "")] }, pk.status_text) : null,
    actionRow(ctx, pk.actions));
}

function standingsTable(l) {
  const rows = l.standings || [];
  const cid = sid("st-cap", l.key);
  const hasOdds = rows.some((r) => r.playoffs_pct != null);
  const hasStreak = rows.some((r) => opt(r, "streak"));
  const spots = opt(l.odds || {}, "spots"); // the playoff line is drawn under the last team that gets in
  return el("div", { class: "pl-table-wrap", role: "region", "aria-labelledby": cid, tabindex: "0" },
    el("table", { class: "pl-table" },
      el("caption", { id: cid, class: "sr-only" }, l.standings_caption),
      el("thead", {}, el("tr", {},
        el("th", { scope: "col", class: "num" }, w("col_rank")), el("th", { scope: "col" }, w("col_team")), el("th", { scope: "col", class: "num" }, w("col_record")),
        hasStreak ? el("th", { scope: "col", class: "num pl-col-pf" }, say("col_streak", "Streak")) : null,
        el("th", { scope: "col", class: "num pl-col-pf" }, w("col_points")), hasOdds ? el("th", { scope: "col", class: "num" }, w("col_playoffs")) : null)),
      el("tbody", {}, rows.map((r) => {
        return el("tr", { class: [r.mine ? "mine" : "", spots && r.rank === spots ? "line" : ""], "aria-current": r.mine ? "true" : null },
          el("td", { class: "num" }, String(r.rank)),
          el("th", { scope: "row" }, teamName(r.name, l.key, opt(r, "id")), r.mine ? el("span", { class: "pl-tag label" }, w("you")) : null),
          el("td", { class: "num" }, r.record || ""),
          hasStreak ? el("td", { class: "num pl-col-pf" }, opt(r, "streak") || "") : null,
          el("td", { class: "num pl-col-pf" }, r.pf != null ? num(r.pf) : ""),
          hasOdds ? el("td", { class: "num" }, pctText(r.playoffs_pct)) : null);
      }))));
}

// Riley's power rankings: who is really good, whatever the record says.
const heat = (f) => (f > 0.08 ? say("hot", "Hot") : f < -0.08 ? say("cold", "Cold") : ""); // the crew's own line (engine/intel.py)
const lucky = (x) => (x == null ? "" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}`);
function powerTable(l) {
  const cid = sid("pw-cap", l.key);
  return el("div", { class: "pl-table-wrap", role: "region", "aria-labelledby": cid, tabindex: "0" },
    el("table", { class: "pl-table" },
      el("caption", { id: cid, class: "sr-only" }, `${say("power", "Power")}, ${l.name}`),
      el("thead", {}, el("tr", {},
        el("th", { scope: "col", class: "num" }, w("col_rank")), el("th", { scope: "col" }, w("col_team")),
        el("th", { scope: "col", class: "num" }, say("power", "Power")), el("th", { scope: "col", class: "num" }, say("col_last3", "Last 3")),
        el("th", { scope: "col", class: "num pl-col-pf" }, say("col_allplay", "All-play")), el("th", { scope: "col", class: "num" }, say("col_luck", "Luck")))),
      el("tbody", {}, l.power.map((r) => el("tr", { class: r.mine ? "mine" : null, "aria-current": r.mine ? "true" : null },
        el("td", { class: "num" }, String(r.rank)),
        el("th", { scope: "row" }, teamName(r.name, l.key, opt(r, "id")), r.mine ? el("span", { class: "pl-tag label" }, w("you")) : null),
        el("td", { class: "num" }, String(r.power)),
        el("td", { class: "num" }, num(r.last3), heat(r.form) ? el("span", { class: ["pl-heat", r.form > 0 ? "hot" : "cold"] }, heat(r.form)) : null),
        el("td", { class: "num pl-col-pf" }, r.allplay || ""),
        el("td", { class: "num" }, lucky(r.luck)))))));
}
function standingsCard(ctx, view, l) {
  const power = opt(l, "power") || [];
  const on = power.length && table[l.key] === "power";
  const foot = on ? say("power_foot", "Power is how strong a team is now. Luck is wins above (+) or below (−) what its scores earned.")
    : opt(l.odds || {}, "foot");
  return el("div", { class: "pl-card" }, section({ title: w("standings"), id: sid("st", l.key),
    help: on ? helpTip(ctx, view, "luck") : helpTip(ctx, view, "odds"),
    tools: power.length ? segmented(ctx, { label: say("table_label", "Which table"), name: sid("table", l.key), value: on ? "power" : "standings",
      options: [{ value: "standings", label: w("standings") }, { value: "power", label: say("power", "Power") }],
      onChange: (v) => { table[l.key] = v; if (ctx && ctx.rerender) ctx.rerender(); return true; } }) : null },
  on ? powerTable(l) : standingsTable(l),
  foot ? el("p", { class: "pl-muted pl-small" }, foot) : null));
}

// The score, right under the title: both sides and the chance to win.
function scoreStrip(ctx, view, l) {
  const m = l.matchup;
  if (!m) return null;
  const live = m.state !== "pre";
  const side = (t, lead, tid) => el("div", { class: ["pl-strip-s", lead ? "lead" : ""] }, teamName(t.name, l.key, tid),
    el("strong", { class: "num" }, num(live ? t.score : t.proj)));
  const a = live ? m.me.score : m.me.proj, b = live ? m.them.score : m.them.proj;
  return el("div", { class: "pl-strip", role: "group", "aria-label": say("the_score", "The score") },
    side(m.me, live && a > b, opt(l.team || {}, "id")), side(m.them, live && b > a, opt(m.them, "id")), // a projection leads nobody yet
    el("div", { class: "pl-strip-w" },
      el("span", {}, [live ? "" : w("projected"), m.text].filter(Boolean).join(" · ")),
      m.win_pct == null ? null : el("span", { class: "pl-strip-p" }, m.win_label, " ", el("strong", { class: "num" }, pctText(m.win_pct)), helpTip(ctx, view, "winprob")),
      m.win_pct == null ? null : el("span", { class: "pl-track", "aria-hidden": "true" }, el("span", { class: "pl-fill", style: { "--p": `${pct(m.win_pct)}%` } }))));
}

function scoreboard(l) {
  const games = [...(l.scoreboard || [])].sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0)); // your game first
  return el("ul", { class: "pl-list pl-games", "aria-label": l.scores_label }, games.map((g) => {
    const a = +g.away_pts || 0, h = +g.home_pts || 0;
    return el("li", { class: ["pl-game", g.mine ? "mine" : ""] },
      g.mine ? el("span", { class: "pl-tag label" }, w("your_game")) : null,
      el("span", { class: ["pl-g-t", a > h ? "lead" : ""] }, teamName(g.away, l.key, opt(g, "away_id")), el("span", { class: "num" }, num(g.away_pts))),
      el("span", { class: ["pl-g-t", h > a ? "lead" : ""] }, teamName(g.home, l.key, opt(g, "home_id")), el("span", { class: "num" }, num(g.home_pts))));
  }));
}

export function render(view, ctx) {
  useWords(view, ctx);
  const root = el("div", { class: "pl pl-at-team", "data-place": "team" });
  root.appendChild(el("header", { class: "pl-head" }, el("h1", { class: "pl-h1", id: "pl-h1-team", tabindex: "-1" }, w("team_h1") || title), sampleNote(view)));
  if (!view) { root.appendChild(skeleton(ctx, 8)); return root; }
  if (opt(view, "error") && !opt(view, "leagues")) { root.appendChild(errorBox(ctx, view.error)); return root; }
  const l = leagueOf(view, pickLeague(view, ctx));
  if (!l) { root.appendChild(noLeagues(ctx, view)); return root; }
  // one league at a time: the shell's league bar marks this one (there is no "All leagues" here)
  root.setAttribute("data-one-league", "");
  root.setAttribute("data-league", l.key);
  root.classList.add(sportClass(l.sport) || "s-none");
  const t = l.team || {};
  root.appendChild(el("div", { class: "pl-team-h" },
    el("h2", { class: "pl-h2", id: sid("team", l.key) }, t.name || l.name),
    el("p", { class: "pl-muted" }, [t.name ? l.name : "", t.record, t.rank_text].filter(Boolean).join(" · ")),
    l.url ? el("a", { class: "pl-out-link", href: l.url, target: "_blank", rel: "noopener noreferrer" },
      l.open_text, el("span", { "aria-hidden": "true" }, " ↗"), el("span", { class: "sr-only" }, " " + w("opens_outside"))) : null));
  // on a narrow screen Pickups is far down the page: one waiting for a yes is said here, with the way to it
  const asks = (l.pickups || []).filter((pk) => pk.status === "pending").length;
  if (asks) root.appendChild(el("p", { class: "pl-team-asks" }, el("button", { type: "button", class: "pl-link", on: { click: () => P.showHere(ctx, sid("pk", l.key)) } },
    fill(asks === 1 ? say("pickup_waits", "1 pickup needs your OK") : say("pickups_wait", "{n} pickups need your OK"), { n: asks }))));
  const strip = scoreStrip(ctx, view, l);
  if (strip) root.appendChild(strip);
  if (l.house && l.house.text) root.appendChild(el("p", { class: "pl-goal whole" }, el("span", { class: "pl-word label" }, w("goal")), " ", l.house.text));

  const lu = l.lineup;
  const left = el("div", { class: "pl-stack" });
  const right = el("div", { class: "pl-stack" });
  root.appendChild(el("div", { class: "pl-grid pl-team-grid" }, left, right));

  if (!lu) {
    left.appendChild(el("div", { class: "pl-card" }, section({ title: w("lineup"), id: sid("lu", l.key) },
      l.error ? errorBox(ctx, l.error, (l.error_action || null)) : lu === undefined ? skeleton(ctx, 6)
        : empty(ctx, w("no_lineup_title"), (l.paused && l.paused.text) || w("no_lineup_text")))));
  } else {
    const slots = lu.slots || [];
    const played = slots.some((s) => s.player && s.player.pts != null);
    // with a game on, the strip above already says the total
    left.appendChild(el("div", { class: "pl-card pl-lineup" }, section({ title: w("lineup"), id: sid("lu", l.key), meta: strip ? null : lu.total_text || null },
      checkLine(ctx, lu),
      slots.length ? [colHead(played ? w("col_points") : w("projected")), el("ol", { class: "pl-slots", "aria-label": w("starters_by_slot") }, slots.map((s) => slotRow(s, l.key)))]
        : empty(ctx, w("no_starters"), ""))));
    const ap = autopilotCard(ctx, l, lu);
    if (ap) left.appendChild(ap);
    const bench = lu.bench || [];
    const ir = lu.ir || [];
    left.appendChild(el("div", { class: "pl-card" }, section({ title: w("bench"), id: sid("bench", l.key), count: bench.length, countWord: w("players") },
      bench.length ? [colHead(w("projected")), playerRows(bench, w("bench"), l.key)] : empty(ctx, w("bench_empty"), ""))));
    if (ir.length || lu.ir_text) {
      left.appendChild(el("div", { class: "pl-card" }, section({ title: w("ir"), id: sid("ir", l.key) },
        lu.ir_text ? el("p", { class: "pl-muted" }, lu.ir_text) : null,
        ir.length ? playerRows(ir, w("ir"), l.key) : null)));
    }
    const theirs = (opt(opt(l, "opp") || {}, "roster") || []).filter((p) => p.starter);
    if (theirs.length && l.matchup) left.appendChild(fold({ class: "pl-card", id: sid("opp", l.key),
      title: el("h3", { class: "pl-h label" }, say("their_lineup", "Their lineup")), meta: l.matchup.them.name },
    colHead(w("projected")), playerRows(theirs, say("their_lineup", "Their lineup"), l.key)));
  }
  // full width, under both columns
  if ((l.scoreboard || []).length) root.appendChild(el("div", { class: "pl-card" }, section({ title: w("around_league"), id: sid("sb", l.key) }, scoreboard(l))));

  // Notes: what to check on this team first, the talk about the rest of the league folded under it
  const notes = l.notes;
  const note = (n) => el("li", { class: ["pl-need", "pl-tone-" + toneOf(n.level)] },
    el("p", { class: "pl-need-t" }, el("span", { class: "sr-only" }, levelWord(n), ": "), n.title),
    n.text ? el("p", { class: "pl-need-x" }, n.text) : null,
    n.action ? actionRow(ctx, [n.action]) : null);
  const talk = (notes || []).filter((n) => /^(info|good)$/.test(n.level));
  const check = notes && notes.filter((n) => !talk.includes(n));
  right.appendChild(el("div", { class: "pl-card" }, section({ title: say("to_check", "To check"), id: sid("notes", l.key), count: check && check.length, countWord: w("notes_word") },
    listOr(ctx, check, { class: "pl-needs", label: say("to_check", "To check"), good: !l.error, emptyTitle: w("notes_empty_title"), emptyText: l.error || w("notes_empty_text") }, note)),
  talk.length ? fold({ title: say("league_talk", "League talk"), count: talk.length, countWord: w("notes_word") },
    el("ul", { class: "pl-list pl-needs", "aria-label": say("league_talk", "League talk") }, talk.map(note))) : null));

  const picks = l.pickups;
  right.appendChild(el("div", { class: "pl-card" }, section({ title: w("pickups"), id: sid("pk", l.key), meta: w("pickups_meta"), count: picks && picks.length, countWord: w("pickups_word"),
    help: helpTip(ctx, view, "value") },
  listOr(ctx, picks, { class: "pl-needs", label: w("pickups"), emptyTitle: w("pickups_empty_title"), emptyText: l.error || opt(l.lineup || {}, "over") || w("pickups_empty_text") },
    (pk) => pickupItem(ctx, pk, l.key)))));
  if ((l.standings || []).length) right.appendChild(standingsCard(ctx, view, l));
  return root;
}

export default { id, title, icon, render };
