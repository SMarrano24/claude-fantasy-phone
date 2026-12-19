// Front office: the meeting clock (Call a meeting), the game plan, every desk and its latest memo, Ask a desk, the
// boss's chair, predictions and their record, standing orders, trade reviews, past meetings and the board.
// Four tabs, so each screen has one job: Game plan, Desks, Track record, Board.
// Everything here is view.office (fantasy/office/view.py shape(), the same for the Mac and the phone; the phone's copy
// has no buttons that need the Mac). Python writes the sentences; this file lays them out.
import { P, planCard } from "./today.js";

const { el, sid, byId, forget, canSend, section, fold, moreButton, pill, sampleNote, skeleton, empty, errorBox, listOr, actBox, actionRow, run, rich, w,
  say, fill, opt, useWords, withPicks, toneOf, msOf } = P;

export const id = "office";
export const title = "Front office";
export const icon = "office";

const typed = { q: "", desk: "", order: "" }; // kept across re-renders
let last = null;                              // the question just asked, until its answer is on the board: {q, desk, text, busy, again}
const FIRST = { board: 5, open: 6, late: 6, graded: 6, reviews: 3, meetings: 5 }; // shown before "Show more"
const all = {};                               // list -> show everything
const MOOD = { good: "good", watch: "warn", worry: "bad" };
export function _reset() { typed.q = ""; typed.desk = ""; typed.order = ""; last = null; for (const k of Object.keys(all)) delete all[k]; }

const tabLabel = (o, key) => ((o.tabs || []).find((t) => t.id === key) || { label: "" }).label;
const busyDot = () => el("span", { class: "pl-spin", "aria-hidden": "true" });

// A long list: the first few, then "Show 104 more".
function some(o, key, items, label, cls, each) {
  const n = FIRST[key];
  const shown = all[key] ? items : items.slice(0, n);
  const lid = (i) => sid("off", key, "row", i);
  return [
    el("ul", { class: ["pl-list", cls], id: sid("off-list", key), "aria-label": label }, shown.map((x, i) => {
      const li = each(x);
      li.setAttribute("id", lid(i)); li.setAttribute("tabindex", "-1"); // "Show more" puts the keyboard on the first new one
      return li;
    })),
    items.length > shown.length ? moreButton(null, { id: sid("off-more", key), n: items.length - shown.length, rerender: o.rerender, focus: lid(n),
      show: () => { all[key] = true; } }) : null,
  ];
}

/* ---------------------------------------------- the meeting, or the clock ---------------------------------------- */
function meetingCard(o) {
  const m = o.meeting;
  if (m) {
    return el("div", { class: "pl-card" }, section({ title: m.label, id: "pl-off-meeting" }, // how far it is: the line at the top
      el("p", { role: "status" }, busyDot(), " ", m.text),
      opt(m, "why") ? el("p", { class: "pl-muted" }, m.why) : null,
      el("ul", { class: "pl-list pl-steps", "aria-label": m.label }, m.steps.map((s) => el("li", { class: "st-" + s.state, "data-id": s.desk },
        el("span", { class: "dot", "aria-hidden": "true" }), el("span", { class: "pl-set-l" }, s.name), " ", el("span", { class: "pl-muted" }, s.state_text))))));
  }
  const t = o.table;
  if (!t) return null;
  return el("div", { class: "pl-card" }, section({ title: t.eyebrow, id: "pl-off-meeting" },
    el("p", {}, t.title),
    t.paused_text ? el("p", { class: "pl-need-x" }, t.paused_text) : null,
    t.last ? el("p", { class: "pl-muted" }, t.last) : null,
    t.coming.length ? el("div", {}, el("h3", { class: "pl-h label" }, t.coming_title),
      el("ul", { class: "pl-list pl-steps", "aria-label": t.coming_title }, t.coming.map((x) => el("li", {}, el("span", { class: "dot", "aria-hidden": "true" }),
        el("span", {}, x.label), " ", el("span", { class: "pl-muted" }, x.when))))) : null,
    el("p", { class: "pl-muted pl-small" }, t.limits_text)));
}

/* ---------------------------------------------- the whole game plan ---------------------------------------------- */
function wholePlan(p) {
  const list = (title, items) => items.length ? [el("h3", { class: "pl-h label" }, title), el("ul", { class: "pl-plain pl-moves", "aria-label": title }, items)] : null;
  return fold({ id: "pl-off-whole-plan", title: w("plan_more") },
    p.summary ? el("p", {}, rich(p.summary)) : null,
    p.moves.length ? list(w("plan_moves"), p.moves.map((m) => el("li", {}, el("b", {}, m.text), m.small ? el("span", { class: "pl-muted pl-small" }, " " + m.small) : null,
      m.why ? el("p", { class: "pl-need-x" }, m.why) : null))) : el("p", { class: "pl-muted" }, p.moves_empty),
    list(w("plan_leagues"), p.leagues.map((l) => el("li", {}, el("b", {}, l.league), " ", pill(l.mood_text), " ", l.line))),
    list(w("plan_watch"), p.watch.map((t) => el("li", {}, rich(t)))),
    list(p.rulings_title, p.rulings.map((r) => el("li", {}, el("b", {}, r.question), " ", r.text))));
}

/* ---------------------------------------------- desks ------------------------------------------------------------ */
const shortRecord = (r) => (opt(r, "n") ? fill(say("record_short", "{r} of {n} right"), { r: opt(r, "right") || 0, n: r.n }) : "");

// A desk: its name, its latest headline, when, and how often it is right. The memo, its record and its notebook unfold.
function deskCard(d) {
  const tid = sid("desk", d.id);
  const m = d.latest;
  const note = m && (opt(m, "for_sam") || opt(m, "highlight"));
  const lessons = opt(d, "lessons") || [], notes = opt(d, "notes") || [];
  const report = (opt(d, "report") || []).flatMap((x) => x.items || []);
  const h = (t) => el("h4", { class: "pl-h label" }, t);
  return el("li", { class: "pl-desk", "data-id": d.id, "aria-labelledby": tid },
    el("div", { class: "pl-trade-top" }, el("h3", { class: "pl-desk-n", id: tid }, d.name),
      shortRecord(d.record) ? el("span", { class: "pl-muted pl-small num" }, shortRecord(d.record)) : null),
    d.state === "writing" ? el("p", { class: "pl-status st-working" }, busyDot(), " ", d.state_text) : null,
    m ? [opt(m, "headline") ? el("p", { class: "pl-memo-t" }, rich(m.headline)) : note ? el("p", { class: "pl-memo-t" }, rich(note)) : null, el("p", { class: "pl-muted pl-small" }, P.cap(m.when || ""))]
      : el("p", { class: "pl-muted" }, d.no_memo),
    fold({ class: "small", title: m ? say("read_memo", "Read the memo") : say("about_desk", "About this desk") },
      m && note ? el("p", {}, rich(note)) : null,
      report.map((x) => el("div", { class: "pl-rep" }, x.title ? el("p", { class: "pl-set-l" }, x.title) : null, opt(x, "text") ? el("p", {}, rich(x.text)) : null,
        opt(x, "small") ? el("p", { class: "pl-muted pl-small" }, x.small) : null)),
      lessons.length ? [h(say("lessons", "What it has learned")), el("ul", { class: "pl-plain" }, lessons.map((t) => el("li", {}, rich(t))))] : null,
      notes.length ? [h(opt(d, "notes_title") || ""), el("ul", { class: "pl-plain" }, notes.map((t) => el("li", {}, rich(t))))] : null,
      el("p", { class: "pl-muted pl-small" }, d.role), el("p", { class: "pl-muted pl-small" }, d.record.text)));
}

/* ---------------------------------------------- ask a desk, the boss's chair ------------------------------------- */
function answerRows(ctx, o) {
  const posts = o.board.items.filter((b) => opt(b, "kind") === "answer").slice(0, 4); // the board is newest first
  const rows = posts.map((b) => el("li", { "data-id": b.id },
    el("p", { class: "pl-muted pl-small" }, [b.who, b.when].filter(Boolean).join(" · ")),
    b.q_text ? el("p", { class: "pl-q" }, b.q_text) : null,
    el("p", {}, rich(opt(b, "body") || opt(b, "headline") || ""))));
  if (last && !posts.some((b) => last.text && opt(b, "body") && last.text.startsWith(b.body))) {
    rows.unshift(el("li", { "data-id": "last" },
      el("p", { class: "pl-q" }, last.q),
      last.busy ? el("p", { class: "pl-status st-working" }, busyDot(), " ", last.text || w("answer_waiting")) : el("p", {}, rich(last.text)),
      last.again ? el("div", { class: "pl-acts" }, el("button", { type: "button", class: "btn quiet pl-btn", id: "pl-off-ask-again", on: { click: last.again } },
        el("span", { class: "pl-btn-l" }, w("try_again")))) : null));
  }
  return el("ul", { class: "pl-list pl-answers", "aria-label": w("answer_label"), "aria-live": "polite" }, rows);
}

// A text box with its letters-left line and one button. o: {id, label, max, value, set(text), send(text, button), …}
function writeBox(f) {
  const nid = f.id + "-n";
  const go = (ev) => {
    const b = byId(f.id + "-go");
    if (ev) ev.preventDefault();
    if (b && b.getAttribute("aria-disabled") === "true") return;
    const text = f.value().trim();
    if (!text) { const t = byId(f.id); if (t) t.focus(); return; }
    f.send(text, b);
  };
  const t = el("textarea", { id: f.id, class: "pl-text", rows: f.rows, maxlength: String(f.max), placeholder: f.placeholder || null, "aria-describedby": nid, on: {
    input: (ev) => {
      f.set(ev.currentTarget.value.slice(0, f.max));
      const n = byId(nid); if (n) n.textContent = fill(w("letters_left"), { n: f.max - f.value().length });
    },
    keydown: (ev) => { if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) go(ev); },
  } });
  t.value = f.value();
  return [
    el("div", { class: "pl-field" }, el("label", { for: f.id }, f.label), t,
      el("p", { class: "pl-muted pl-small", id: nid }, fill(w("letters_left"), { n: f.max - f.value().length }))),
    actBox(f.id, el("button", { type: "button", class: ["btn", f.primary ? "primary" : "", "pl-btn"], id: f.id + "-go", "aria-disabled": f.off ? "true" : null, on: { click: () => go() } },
      el("span", { class: "pl-btn-l" }, f.button))),
  ];
}
function emptyBox(boxId, max) {
  const t = byId(boxId);
  if (t) { t.value = ""; forget(t); }
  const n = byId(boxId + "-n"); if (n) n.textContent = fill(w("letters_left"), { n: max });
}
// The button shows the shared busy / failed states for what it sends now (each question is its own action).
function send(ctx, a, btn, label, after, o = {}) {
  if (btn) { btn.setAttribute("data-akey", P.actionKey(a)); btn.__label = label; }
  return run(ctx, a, btn, Object.assign({ repeatable: true, after }, o));
}

// One question to a desk. It stands above the answers until its own answer is on the board; one that failed says why and
// can be asked again.
function askDesk(ctx, o, text, desk, btn) {
  const ask = o.boss.ask, a = withPicks(ask, { desk, question: text });
  const mine = last = { q: text, text: opt(ask, "wait_text") || "", busy: true };
  const ended = (r) => {
    if (last !== mine) return; // another question was asked since
    const bad = !r || opt(r, "ok") === false || !!opt(r, "busy");
    const said = r && (opt(r, "answer") || (bad ? opt(r, "said") : "")) || (bad ? w("answer_failed") : "");
    if (!said) last = null;
    else Object.assign(mine, { text: said, busy: false, again: bad ? () => askDesk(ctx, o, text, desk, null) : null });
    if (document.querySelector(".pl-at-office")) o.rerender(); // not on this page any more: it's right the next time it's drawn
  };
  const p = send(ctx, a, btn, ask.label, (r) => {
    if (!(r && (r.ok === false || opt(r, "busy")))) { typed.q = ""; emptyBox("pl-off-ask-q", o.ask_max); }
    if (!(r && opt(r, "pending"))) ended(r);
    else o.rerender("pl-off-ask-q");
  }, { quietOk: true, late: ended });
  o.rerender("pl-off-ask-q");
  return p;
}

function askBox(ctx, o) {
  const b = opt(o, "boss");
  const answers = answerRows(ctx, o);
  if (!b || !canSend(ctx, b.ask)) { // the phone reads the answers; questions are asked on the Mac
    return answers.childNodes.length ? el("div", { class: "pl-card" }, section({ title: w("ask_desk"), id: "pl-off-ask" },
      el("p", { class: "pl-muted pl-small" }, w("office_mac_only")), answers)) : null;
  }
  const who = typed.desk || b.targets[0].id;
  // "Everyone (the general manager answers for the room)": the long part goes under the box, not in it
  const all1 = /^(.+?) \((.+)\)$/.exec(b.targets[0].name);
  const name = (d) => (d === b.targets[0] && all1 ? all1[1] : d.name);
  return el("div", { class: "pl-card" }, section({ title: w("ask_desk"), id: "pl-off-ask" },
    b.here ? el("p", { class: "pl-state label" }, b.eyebrow) : null,
    el("div", { class: "pl-field" }, el("label", { for: "pl-off-ask-desk" }, w("ask_who")),
      el("select", { id: "pl-off-ask-desk", class: "pl-select", on: { change: (ev) => { typed.desk = ev.currentTarget.value; } } },
        b.targets.map((d) => el("option", { value: d.id, selected: d.id === who }, name(d)))),
      all1 ? el("p", { class: "pl-muted pl-small" }, P.cap(all1[2]) + ".") : null),
    writeBox({ id: "pl-off-ask-q", label: b.ask_label, placeholder: b.placeholder, rows: "3", max: o.ask_max, primary: true, button: b.ask.label, off: !!(last && last.busy), // one question at a time
      value: () => typed.q, set: (t) => { typed.q = t; },
      send: (text, btn) => askDesk(ctx, o, text, typed.desk || b.targets[0].id, btn) }),
    answers,
    el("div", { class: "pl-sub" },
      el("p", { class: "pl-muted pl-small" }, b.text),
      actionRow(ctx, b.here ? [b.meet, b.leave] : [b.join], { repeatable: true, quiet: true }))));
}

/* ---------------------------------------------- predictions ------------------------------------------------------ */
const deskName = (o, d) => { const x = (o.desks || []).find((y) => y.id === d.desk); return x ? x.name : d.name; };
function predictions(o) {
  const pr = o.predictions;
  if (!pr) return null;
  const row = (p, chip, sub, cls) => el("li", { class: cls, "data-id": p.id }, el("span", { class: "pl-pr-q" }, p.q), " ", chip, el("span", { class: "pl-pr-s pl-muted pl-small" }, sub));
  const late = pr.open.filter((p) => opt(p, "waiting")), ahead = pr.open.filter((p) => !opt(p, "waiting")); // the day has passed: they wait for their grade
  return [
    el("div", { class: "pl-card" }, section({ title: pr.record_title, id: "pl-off-pred" },
      el("p", { class: "pl-big" }, shortRecord(pr.record) || pr.record.text),
      opt(pr, "unsettled_text") ? el("p", {}, pr.unsettled_text) : null,
      el("p", { class: "pl-muted" }, pr.text),
      pr.calibration.length || pr.by_desk.length ? fold({ title: pr.honest_title }, shortRecord(pr.record) ? el("p", {}, pr.record.text) : null,
        el("ul", { class: "pl-plain", "aria-label": pr.honest_title }, pr.calibration.map((c) => el("li", {}, el("b", { class: "num" }, c.range), " ", c.text))),
        pr.by_desk.length ? [el("h3", { class: "pl-h label" }, pr.by_desk_title),
          el("ul", { class: "pl-list pl-steps", "aria-label": pr.by_desk_title }, pr.by_desk.map((d) => el("li", {}, el("span", { class: "dot", "aria-hidden": "true" }), el("span", {}, deskName(o, d)), " ",
            el("span", { class: "pl-muted num", title: d.text }, shortRecord(d) || d.text))))] : null) : null)),
    el("div", { class: "pl-card" }, section({ title: pr.graded_title, id: "pl-off-graded", count: pr.graded.length, countWord: w("preds_word") },
      pr.graded.length ? some(o, "graded", pr.graded, pr.graded_title, "pl-preds", (p) => row(p,
        el("span", { class: "pl-pct num" }, `${opt(p, "settled") === false ? p.badge : p.right ? say("pred_right", "Right") : say("pred_wrong", "Wrong")} · ${fill(say("said_pct", "said {n}%"), { n: p.prob })}`),
        [opt(p, "settled") === false ? "" : p.outcome_text, p.who].filter(Boolean).join(" · "), opt(p, "settled") === false ? "g-none" : p.right ? "g-right" : "g-wrong")) : el("p", { class: "pl-muted" }, pr.graded_empty))),
    el("div", { class: "pl-card" }, section({ title: pr.open_title, id: "pl-off-open", count: ahead.length, countWord: w("preds_word") },
      ahead.length ? some(o, "open", ahead, pr.open_title, "pl-preds", (p) => row(p, el("span", { class: "num pl-pct" }, p.badge), [p.who, p.due_text].filter(Boolean).join(" · ")))
        : el("p", { class: "pl-muted" }, pr.open_empty),
      late.length ? fold({ title: opt(pr, "waiting_title"), count: late.length, countWord: w("preds_word") }, opt(pr, "waiting_text") ? el("p", { class: "pl-muted pl-small" }, pr.waiting_text) : null,
        some(o, "late", late, opt(pr, "waiting_title"), "pl-preds", (p) => row(p, el("span", { class: "num pl-pct" }, p.badge), [p.who, String(p.due_text || "").split(" · ")[0]].filter(Boolean).join(" · ")))) : null)),
  ];
}

/* ---------------------------------------------- standing orders -------------------------------------------------- */
function orders(ctx, o) {
  const s = opt(o, "orders");
  if (!s) return null;
  const addA = opt(s, "add");
  return el("div", { class: "pl-card" }, section({ title: tabLabel(o, "orders") || w("orders"), id: "pl-off-orders", count: s.items.length, countWord: w("orders_word") },
    s.items.length ? el("ul", { class: "pl-list pl-needs", "aria-label": w("orders") }, s.items.map((x) =>
      el("li", { class: "pl-need pl-tone-info", "data-id": x.at },
        el("p", { class: "pl-need-t" }, x.text),
        el("p", { class: "pl-muted pl-small" }, P.cap(x.when)),
        actionRow(ctx, [opt(x, "remove")])))) : el("p", { class: "pl-muted" }, s.empty),
    addA && canSend(ctx, addA) ? writeBox({ id: "pl-off-order", label: s.label, placeholder: s.placeholder, rows: "3", max: o.order_max, button: addA.label,
      value: () => typed.order, set: (t) => { typed.order = t; },
      send: (text, btn) => send(ctx, withPicks(addA, { text }), btn, addA.label, (r) => {
        if (!(r && r.ok === false)) { typed.order = ""; emptyBox("pl-off-order", o.order_max); }
      }) }) : null));
}

/* ---------------------------------------------- reviews, meetings, the board ------------------------------------- */
function reviews(o) {
  const s = opt(o, "reviews");
  if (!s) return null;
  return el("div", { class: "pl-card" }, section({ title: tabLabel(o, "reviews") || w("reviews"), id: "pl-off-reviews" },
    s.items.length ? some(o, "reviews", s.items, w("reviews"), "pl-board-list", (x) => el("li", { "data-id": x.id },
      el("p", { class: "pl-muted pl-small" }, x.eyebrow),
      el("p", { class: "pl-memo-t" }, pill(x.verdict_text, toneOf(x.level)), " ", x.headline),
      el("p", {}, x.swap_text),
      x.why ? el("p", {}, x.why) : null,
      x.better_text ? el("p", { class: "pl-need-x" }, x.better_text) : null,
      opt(x, "app_text") ? el("p", { class: "pl-muted pl-small" }, x.app_text) : null)) : el("p", { class: "pl-muted" }, s.empty)));
}
function meetings(o) {
  const s = opt(o, "meetings");
  if (!s) return null;
  return el("div", { class: "pl-card" }, section({ title: tabLabel(o, "meetings") || w("meetings"), id: "pl-off-meetings" },
    s.items.length ? some(o, "meetings", s.items, w("meetings"), "pl-board-list", (x) => el("li", { "data-id": x.id },
      el("p", { class: "pl-memo-t" }, x.text),
      opt(x, "why") ? el("p", { class: "pl-muted pl-small" }, x.why) : null,
      (x.gist || []).length ? fold({ class: "small", title: opt(x, "headline") || x.label }, el("ul", { class: "pl-plain" }, x.gist.map((g) => el("li", {}, rich(g)))))
        : el("p", { class: "pl-muted" }, x.no_gist))) : el("p", { class: "pl-muted" }, s.empty)));
}
function board(o) {
  const s = opt(o, "board");
  if (!s) return null;
  return el("div", { class: "pl-card" }, section({ title: tabLabel(o, "board") || w("board_label"), id: "pl-off-board" },
    s.items.length ? some(o, "board", s.items, w("board_label"), "pl-board-list", (b) => el("li", { "data-id": b.id },
      el("p", { class: "pl-muted pl-small" }, el("b", {}, opt(b, "who_to") || b.who), " · ", [b.kind_text, b.when].filter(Boolean).join(" · "),
        b.mood_text ? [" ", pill(b.mood_text, MOOD[b.mood] || "muted")] : null),
      b.q_text ? el("p", { class: "pl-q" }, b.q_text) : null,
      opt(b, "headline") && (long(b) || !starts(opt(b, "body"), b.headline)) ? el("p", { class: "pl-memo-t" }, rich(b.headline)) : null,
      !opt(b, "body") ? null : long(b) ? fold({ class: "small", title: say("read_all", "Read it all") }, el("p", {}, rich(b.body))) : el("p", {}, rich(b.body)))) : el("p", { class: "pl-muted" }, s.empty)));
}
// A long memo shows its headline first and opens on a click, so the board reads like a list.
const long = (b) => !!opt(b, "headline") && String(opt(b, "body") || "").length > 320;
// A note's headline is often just its first words again ("On your Malkin note: it was right for…").
const starts = (body, head) => !!body && String(body).startsWith(String(head).replace(/[….\s]+$/, ""));

export function render(view, ctx) {
  useWords(view, ctx);
  const root = el("div", { class: "pl pl-at-office", "data-place": "office" });
  const head = el("header", { class: "pl-head" }, el("h1", { class: "pl-h1", id: "pl-h1-office", tabindex: "-1" }, w("office_h1") || title));
  root.appendChild(head);
  if (!view) { root.appendChild(skeleton(ctx, 6)); return root; }
  const raw = opt(view, "office");
  if (raw === undefined) { root.appendChild(skeleton(ctx, 6)); return root; }
  if (!raw || raw.error) { root.appendChild(errorBox(ctx, (raw && raw.error) || w("problem"))); return root; }
  // what a thin or older view doesn't send is simply not drawn
  const o = Object.assign({ head: { state: "", text: "" }, intro: "", table: null, desks: [], predictions: null, plan: null, no_plan: null, tabs: [], ask_max: 800, order_max: 400 }, raw);
  for (const k of Object.keys(o)) if (o[k] === null && /^(desks|tabs)$/.test(k)) o[k] = [];
  o.head = o.head || { state: "", text: "" };
  o.board = Object.assign({ empty: "" }, raw.board || {});
  o.board.items = [...(o.board.items || [])].sort((a, b) => msOf(opt(b, "at")) - msOf(opt(a, "at"))); // newest first
  o.rerender = (focusId) => {
    if (ctx && typeof ctx.rerender === "function") { ctx.rerender(focusId); return; }
    const now = document.querySelector(".pl-at-office"); // the one on screen (this render may be an older one)
    if (!now) return;
    now.replaceWith(render(view, ctx));
    const f = focusId && byId(focusId); if (f) f.focus();
  };

  // a meeting needs a league that was read: without one it would end before it began
  const alone = view.leagues && !view.leagues.length;
  const busy = opt(o, "call_busy") || (alone && opt(o, "call") ? w("office_needs_league") : "");
  head.appendChild(el("div", { class: "pl-meeting" },
    o.head.text ? el("p", { class: ["pl-state label", "st-" + (o.head.state || "")] }, el("span", { class: "pl-pulse", "aria-hidden": "true" }), o.head.text) : null,
    busy ? el("p", { class: "pl-muted" }, busy) : actionRow(ctx, [opt(o, "call")], { repeatable: true, quiet: true })));
  const note = sampleNote(view);
  if (note) head.appendChild(note);
  if (o.intro) root.appendChild(el("p", { class: "pl-muted pl-intro" }, o.intro));

  const two = (a, b) => el("div", { class: "pl-grid pl-office-grid" }, el("div", { class: "pl-stack" }, a), el("div", { class: "pl-stack" }, b));
  const quietDesks = o.desks.filter((d) => !d.latest);
  const panels = {
    plan: () => two([planCard(ctx, view.plan, { where: "office", more: o.plan ? wholePlan(o.plan) : null })
      || el("div", { class: "pl-card" }, section({ title: w("game_plan"), id: "pl-plan-office" },
        empty(ctx, o.no_plan ? o.no_plan.title : w("no_plan_title"), alone ? w("office_needs_league") : o.no_plan ? o.no_plan.text : w("no_plan_text")))), meetingCard(o)],
    [askBox(ctx, o), orders(ctx, o)]),
    desks: () => section({ title: w("desks"), id: "pl-off-desks", count: o.desks.length, countWord: w("desks_word") },
      listOr(ctx, [...o.desks.filter((d) => d.latest), ...quietDesks], { class: "pl-desks", label: w("desks_label"), emptyTitle: w("desks"), emptyText: "" }, deskCard)),
    record: () => { const [record, graded, open] = predictions(o) || []; return two([record, graded], [open, reviews(o)]); },
    board: () => two([board(o)], [meetings(o)]),
  };
  const items = [{ id: "plan", label: w("game_plan") }, { id: "desks", label: w("desks") }, { id: "record", label: say("track_record", "Track record") },
    { id: "board", label: say("board_tab", "Board") }];
  const tabs = opt((ctx && ctx.ui) || {}, "tabs");
  root.appendChild(tabs ? tabs({ id: "pl-off-tabs", label: w("office_h1") || title, items, value: "plan", panel: (k) => panels[k]() })
    : el("div", { class: "pl-stack" }, items.map((x) => panels[x.id]())));
  return root;
}

export default { id, title, icon, render };
