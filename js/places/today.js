// Today: what needs the owner, how every game stands, what the crew did, the game plan and the recap.
// Python writes every sentence (fantasy.out.view; labels in view.words); this file only lays the view model out and
// formats numbers and times. It reads only fields view.build sends (tests/v4/places/sample_fields_check.js).
// The shared place helpers (P) live here too and are imported by the other places.
import { when as fmtWhen } from "../ui/fmt.js";
import { playerSheet, teamSheet, toBuilder } from "../ui/details.js";
import { canSend, macLine, markId } from "../ui/action.js";
import { icon as glyph } from "../ui/icons.js";

/* ------------------------------------------------------------------ shared helpers ------------------------------ */

const DOC = () => (typeof document !== "undefined" ? document : null);

// An optional key (the Action's cmd?, confirm?, danger?…): asked with `in`, so it never counts as a guess.
export const opt = (o, k) => (o !== null && typeof o === "object" && k in o ? o[k] : undefined);

// The screen's words (view.words). Every render starts with useWords(view, ctx); w(key) is Python's label for that key.
let WORDS = {};
let SHELL = null; // the shell of the last render: what a pressed name opens its sheet with
export function useWords(view, ctx) { if (view && opt(view, "words")) WORDS = view.words; SHELL = ctx || null; settleMarks(view); return WORDS; }
// A label that may be newer than the saved view: Python's word when it sends one, the plain one here until then.
export const say = (k, plain) => opt(WORDS, k) || plain;
export const w = (k) => (WORDS && typeof WORDS === "object" && Object.keys(WORDS).length ? WORDS[k] : "") || "";
// "{n} letters left" with the numbers filled in (the form is Python's; only the number is the screen's).
export const fill = (form, vals) => String(form || "").replace(/\{(\w+)\}/g, (m, k) => (k in vals ? String(vals[k]) : m));

// el(tag, attrs, ...kids): a DOM element. attrs: class, text, key, on:{event: fn}, any other attribute (true -> "",
// false/null/undefined -> left out). Kids: nodes, strings (as text, never HTML), arrays, null/false (skipped).
// The app re-renders in place (ui/morph.js): the element on screen stays and takes over the new one's handlers (kept in
// __on), so a handler finds its element through ev.currentTarget (or byId), never a captured variable. key (or data-id)
// keeps a list row with its own idea when the list changes.
export function el(tag, attrs, ...kids) {
  const n = DOC().createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "on") {
      n.__on = Object.assign(n.__on || {}, v);
      for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
      continue;
    }
    if (k === "key") { n.setAttribute("data-key", String(v)); continue; }
    if (k === "class") { n.className = Array.isArray(v) ? v.filter(Boolean).join(" ") : v; continue; }
    if (k === "text") { n.textContent = String(v); continue; }
    if (k === "style" && typeof v === "object") { for (const [p, sv] of Object.entries(v)) n.style.setProperty(p, sv); continue; }
    n.setAttribute(k, v === true ? "" : String(v));
    if (k === "data-id" && !opt(attrs, "key")) n.setAttribute("data-key", "id:" + v);
  }
  // Safari stops calling a list a list when its bullets are styled away: say so
  if ((tag === "ul" || tag === "ol") && !opt(attrs || {}, "role")) n.setAttribute("role", "list");
  add(n, kids);
  return n;
}
function add(n, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false || k === "") continue;
    if (Array.isArray(k)) { add(n, k); continue; }
    n.appendChild(typeof k === "object" && k.nodeType ? k : DOC().createTextNode(String(k)));
  }
}

// The element with this id that is really on screen (a captured one may be the render that only fed the morph).
export const byId = (id) => { const d = DOC(); return d && d.getElementById ? d.getElementById(id) : null; };
// The owner's typing is kept by the morph (data-dirty). After a form is sent or filled by a button, forget it.
export function forget(root) {
  const n = typeof root === "string" ? byId(root) : root;
  if (!n) return;
  if (n.removeAttribute) n.removeAttribute("data-dirty");
  for (const x of n.querySelectorAll ? n.querySelectorAll("[data-dirty]") : []) x.removeAttribute("data-dirty");
}

// A stable id for headings and fields, so the shell can put focus back after a re-render.
export function sid(...parts) {
  return "pl-" + parts.map((p) => String(p ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-")).join("-").replace(/-+$/, "");
}

export const sportClass = (sport) => (sport === "hockey" ? "s-hockey" : sport === "football" ? "s-football" : "");
export const toneOf = (level) => ({ urgent: "bad", bad: "bad", error: "bad", warn: "warn", tip: "info", info: "info",
  good: "good", ok: "good" }[level] || "info");
// Words next to every colour, so nothing is said by colour alone: Python's level_text.
export const levelWord = (it) => (it && it.level_text) || "";

// A chance as the view sends it: 0 to 100. pct is the bar's width; pctText never rounds a small chance down to "0%".
export function pct(x) {
  if (x === null || x === undefined || x === "" || isNaN(+x)) return null;
  return Math.max(0, Math.min(100, Math.round(+x)));
}
export function pctText(x) {
  const v = pct(x);
  if (v === null) return "–";
  if (+x > 0 && +x < 1) return "<1%";
  return +x > 99 && +x < 100 ? ">99%" : `${v}%`;
}
export function num(x, d = 1) {
  if (x === null || x === undefined || x === "" || isNaN(+x)) return "–";
  return (+x).toFixed(d);
}

export function leagueOf(view, key) { return ((view && view.leagues) || []).find((l) => l.key === key) || null; }
export function leaguesFor(view, ctx) {
  const all = (view && view.leagues) || [];
  const k = ctx && ctx.league;
  if (!k || k === "all") return all;
  const one = all.filter((l) => l.key === k);
  return one.length ? one : all;
}
export const cap = (s) => String(s || "").charAt(0).toUpperCase() + String(s || "").substring(1);
export const inLeague = (ctx, key) => !ctx || !ctx.league || ctx.league === "all" || !key || key === ctx.league;

// "**bold**" -> <b>, the one markup the recap uses. Never innerHTML.
export function rich(s) {
  const parts = String(s ?? "").split("**");
  return parts.map((p, i) => (i % 2 ? el("b", {}, p) : p));
}

// A name that opens its sheet (ui/details.js): a button that looks like the name it is. No id, or nothing to open a sheet
// with: just the name. Names are never cut in code: the whole name goes to the screen, which wraps it (title = full).
function nameButton(name, key, id, open) {
  const span = el("span", { class: "pl-name", title: name }, name || "");
  if (!key || id === null || id === undefined || !SHELL || typeof opt(SHELL, "sheet") !== "function" || !opt(SHELL, "view")) return span;
  return el("button", { type: "button", class: "pl-nb", "aria-haspopup": "dialog", key: `nb:${key}:${id}`, on: { click: () => open(SHELL) } }, span);
}
// key: the league's. Without it the name is only text (the builder's checkboxes).
export const playerName = (p, key) => (p ? nameButton(p.name, key, opt(p, "id"), (ctx) => playerSheet(ctx, key, p)) : "");
export const teamName = (name, key, id) => nameButton(name, key, id === "" ? null : id, (ctx) => teamSheet(ctx, key, id, name));
// The injury word after a name: "Out", "Questionable" (the letter only where the row is too narrow for the word).
export function injury(p) {
  if (!p || !p.badge) return null;
  const word = p.status_text || p.badge;
  return el("span", { class: ["pl-hurt", /^(o|ir|susp|inj)/i.test(p.badge) ? "bad" : "warn"], title: word },
    el("span", { class: "pl-hurt-w" }, word), word === p.badge ? null : el("span", { class: "pl-hurt-s", "aria-hidden": "true" }, p.badge));
}
// The kit's pill: one look for every verdict, state and level word.
export const pill = (text, tone, cls) => (text ? el("span", { class: ["pill", "tone-" + (tone || "muted"), cls] }, text) : null);
const CALL_TONE = { "do-it": "good", do: "good", "worth-sending": "good", send: "good", "close-call": "warn", close: "warn", maybe: "warn",
  "don-t": "bad", dont: "bad", skip: "bad" };
export function verdict(v) {
  if (!v || typeof v !== "object" || !v.label) return null;
  const slug = (x) => String(x || "").toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
  return pill(v.label, CALL_TONE[slug(v.call)] || CALL_TONE[slug(v.label)] || "muted");
}
// What Claude said about a pickup or an idea: its word, why, and what could go wrong. One look on Today and on Team.
export function claudeLine(v, risk) {
  if (!v || !v.label) return null;
  return [el("p", { class: "pl-claude" }, verdict(v), v.text ? " " + v.text : ""), risk ? el("p", { class: "pl-need-x" }, fill(say("risk_is", "The risk: {x}"), { x: risk })) : null];
}
export function playerChip(p, key) {
  if (!p) return null;
  const meta = [p.pos, p.team].filter(Boolean).join(" · ");
  return el("li", { class: "pl-chip" },
    playerName(p, key),
    meta ? el("span", { class: "pl-chip-meta" }, meta) : null,
    injury(p));
}
export function playerList(list, label, key) {
  const items = (list || []).filter(Boolean);
  if (!items.length) return null;
  return el("ul", { class: "pl-chips", "aria-label": label || null }, items.map((p) => playerChip(p, key)));
}

// One section with an h2 (or h3) the section is named by.
export function section(o, ...body) {
  const id = o.id || sid(o.title);
  const H = "h" + (o.level || 2);
  return el("section", { class: ["pl-sec", o.class], "aria-labelledby": id },
    el("div", { class: "pl-sec-h" },
      el("div", { class: "pl-h-w" }, el(H, { id, class: "pl-h label" }, o.title, o.count ? countBubble(o.count, o.countWord) : null), o.help || null),
      o.meta ? el("span", { class: "pl-sec-meta" }, o.meta) : null,
      o.tools || null),
    body);
}

// "Needs you 2": the number is seen, ", 2 waiting" is heard.
export const countBubble = (n, word) => [el("span", { class: "pl-count num", "aria-hidden": "true" }, String(n)),
  el("span", { class: "sr-only" }, `, ${n} ${word || ""}`)];

// Something to open: one row that says what is inside, then the rest. The morph keeps it open or closed.
export function fold(o, ...body) {
  return el("details", { class: ["pl-fold", o.class], id: o.id || null, open: o.open ? true : null },
    el("summary", {}, el("span", { class: "pl-fold-t" }, o.title, o.count ? countBubble(o.count, o.countWord) : null),
      o.meta ? el("span", { class: "pl-fold-m" }, o.meta) : null),
    el("div", { class: "pl-fold-b" }, body));
}
// "Show 5 more": draws the rest, then the keyboard goes on from the first new one.
export function moreButton(ctx, o) {
  return el("button", { type: "button", class: "btn quiet pl-btn pl-more-btn", id: o.id || null, on: { click: () => { o.show(); o.rerender(o.focus); } } },
    el("span", { class: "pl-btn-l" }, fill(w("show_more"), { n: o.n })));
}
// The small "?" beside a word the app uses: what it means and why it matters (view.help_terms, Python's words).
export function helpTip(ctx, view, term) {
  const t = opt(opt(view, "help_terms") || {}, term);
  if (!t || !ctx || typeof ctx.open !== "function") return null;
  return el("button", { type: "button", class: "pl-tip-b", "aria-label": fill(say("what_is", "What does “{x}” mean?"), { x: t.title }), on: { click: () =>
    ctx.open(() => el("div", { class: "pl-tip-x" }, el("p", {}, t.text), opt(t, "why") ? el("p", { class: "pl-muted" }, t.why) : null), { title: t.title }) } },
  el("span", { "aria-hidden": "true" }, "?"));
}
// Said at the top of every place while the page shows the saved sample.
export const sampleNote = (view) => (opt(view, "sample")
  ? el("p", { class: "pl-sample" }, say("sample_note", "This is saved sample data, not your real leagues.")) : null);

/* loading / empty / error: the kit's when it has them, a plain local one otherwise */
export function skeleton(ctx, n = 3) {
  const ui = (ctx && ctx.ui) || {};
  if (typeof ui.skeleton === "function") { try { const s = ui.skeleton(n); if (s && s.nodeType) return s; } catch (e) { /* local */ } }
  return el("div", { class: "pl-skel", "aria-busy": "true", role: "status", "aria-label": w("loading") || null },
    Array.from({ length: n }, () => el("div", { class: "pl-skel-line" })));
}
// The words of a box whose button only works on the Mac: on the phone the line that says so follows them.
const withMac = (ctx, text, a) => [text, a && !canSend(ctx, a) ? macLine(a) : ""].filter(Boolean).join(" ");
// good: nothing to do is good news, so it wears the green tick; the others are just empty.
export function empty(ctx, title, text, action, good) {
  const ui = (ctx && ctx.ui) || {};
  text = withMac(ctx, text, action);
  if (typeof ui.empty === "function") {
    try {
      const e = ui.empty({ title, text, icon: good ? "check" : undefined, action: action ? actionButton(ctx, action) : undefined });
      if (e && e.nodeType) return e;
    } catch (err) { /* local */ }
  }
  return el("div", { class: "pl-empty" }, el("p", { class: "pl-empty-t" }, title), text ? el("p", { class: "pl-empty-x" }, text) : null,
    action ? actionButton(ctx, action) : null);
}
export function errorBox(ctx, text, retry) {
  const ui = (ctx && ctx.ui) || {};
  const again = retry || { kind: "refresh", args: {}, label: w("try_again") };
  text = withMac(ctx, text, again);
  if (typeof ui.error === "function") {
    try { const e = ui.error({ text, retry: () => run(ctx, again, null, {}) }); if (e && e.nodeType) return e; } catch (err) { /* local */ }
  }
  return el("div", { class: "pl-error", role: "group", "aria-label": w("problem") || null },
    el("p", {}, el("span", { class: "pl-word" }, w("problem") + ": "), text), actionButton(ctx, again));
}
// A list section's body: skeleton while undefined, empty when [], else the items.
export function listOr(ctx, items, o, each) {
  if (items === undefined || items === null) return skeleton(ctx, o.skel || 3);
  if (o.error) return errorBox(ctx, o.error, o.retry);
  if (!items.length) return empty(ctx, o.emptyTitle, o.emptyText, null, o.good);
  return el("ul", { class: ["pl-list", o.class], "aria-label": o.label || null }, items.map(each));
}

/* ------------------------------------------------------------------ actions -------------------------------------- */
// Every owner action is an Action from the view model. The button: confirm box first when the action has one (the
// view model's words), then ctx.act(action) (the shell sends it). run() says what came back: a toast (read out too), and
// the button shows working, done or failed itself, with the reason in words under it. Every button for the same idea
// goes quiet at once (one click = one action). On the phone a sent command waits for the crew: ctx.sent remembers it.

const marks = new Map(); // action key -> {state: busy|done|failed, text, group, t, ran, pending}
const KEEP_MS = 2 * 60 * 60 * 1000; // a done mark stays up to 2 h (the phone's old "Sent … waiting" rule)
export const actionKey = (a) => `${a.kind}:${JSON.stringify(a.args || {})}`;
const groupOf = (a) => { const g = opt(a.args, "id") ?? opt(a.args, "item") ?? opt(a.args, "offer_id"); return g != null ? String(g) : ""; };
export function _marks() { return marks; } // tests
const asking = new Set(); // actions whose confirm box is open: a second press doesn't open a second box
const late = new Map();   // results that came before the press itself was answered
const waiters = new Map(); // a question that is still being answered: action key -> o.late(result), called once
// How a press that took longer ended (window.CF.result, sent by the Mac window): its button says sent or failed.
export function lateResult(key, r) {
  const tell = waiters.get(key);
  if (tell) { waiters.delete(key); tell(r || {}); return; }
  const m = marks.get(key);
  if (!m || m.state !== "busy") return;
  if (!m.pending) { late.set(key, r || {}); return; }
  const bad = !r || opt(r, "ok") === false;
  marks.set(key, Object.assign({}, m, { state: bad ? "failed" : "done", pending: false, t: nowMs(),
    text: bad ? (r && opt(r, "said")) || w("failed") : m.done || w("done") }));
  paint(key, m.group);
}
if (typeof window !== "undefined") {
  const before = window.CF && window.CF.result; // this file asked for again (app.js loadPlace) has its own marks
  window.CF = Object.assign(window.CF || {}, { result: (key, r) => { if (before) before(key, r); lateResult(key, r); } });
}

function nowMs() { return Date.now(); }
function markOf(key) {
  const m = marks.get(key);
  if (m && m.state === "done" && nowMs() - m.t > KEEP_MS) { marks.delete(key); return null; }
  return m || null;
}
// A newer view answers what a mark was waiting for: the crew ran again after a "done" and still offers the same thing, or
// a job that was still working has ended. The button can be pressed again.
function settleMarks(view) {
  const ran = msOf(opt(view, "ran")), built = msOf(opt(view, "built"));
  const working = (opt(opt(view, "crew") || {}, "state")) === "running";
  for (const [k, m] of [...marks]) {
    if ((m.state === "done" && opt(view, "ran") !== m.ran && ran > m.t) || (m.pending && !working && built > m.t + 1000)) {
      marks.delete(k);
      paint(k, m.group);
    }
  }
}
function groupBusy(group) {
  if (!group) return null;
  for (const [k, m] of marks) if (m.group === group && (m.state === "busy" || m.state === "done")) return { k, m };
  return null;
}

// Brings a part of the page into view and puts the keyboard there (a button that fills something further down).
export function showHere(ctx, id, text) {
  const n = byId(id);
  if (n) {
    if (!n.hasAttribute("tabindex") && !/^(a|button|input|select|textarea)$/i.test(n.tagName)) n.setAttribute("tabindex", "-1"); // a heading: the keyboard goes along
    const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (n.focus) n.focus({ preventScroll: true });
    if (n.scrollIntoView) n.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }
  if (text && ctx && typeof ctx.toast === "function") ctx.toast(text, { level: "good" });
}

export async function confirmBox(ctx, c) {
  const ui = (ctx && ctx.ui) || {};
  if (typeof ui.confirm === "function") return !!(await ui.confirm(c));
  return new Promise((resolve) => {
    let settled = false;
    const done = (v, close) => { if (settled) return; settled = true; if (close) close(); resolve(v); };
    const body = (close) => {
      const tid = sid("confirm", c.title);
      const yes = el("button", { type: "button", class: ["btn", opt(c, "danger") ? "danger" : "primary", "pl-btn"], on: { click: () => done(true, close) } }, c.yes || w("yes"));
      const no = el("button", { type: "button", class: "btn quiet pl-btn", on: { click: () => done(false, close) } }, c.no || w("not_now"));
      return el("div", { class: "pl-confirm", role: "alertdialog", "aria-labelledby": tid, "aria-modal": "true" },
        el("h2", { id: tid, class: "pl-confirm-t" }, c.title || ""), c.text ? el("p", {}, c.text) : null,
        el("div", { class: "pl-acts" }, yes, no));
    };
    if (ctx && typeof ctx.open === "function") {
      const r = ctx.open((close) => body(() => close && close()));
      if (r && typeof r.then === "function") r.then(() => done(false));
      return;
    }
    // No shell: a plain <dialog>.
    const d = el("dialog", { class: "pl-dialog" });
    const close = () => { try { d.close(); } catch (e) { /* gone */ } d.remove(); };
    d.appendChild(body(close));
    d.addEventListener("cancel", () => done(false, close));
    DOC().body.appendChild(d);
    if (d.showModal) d.showModal();
  });
}

function paint(key, group) {
  const d = DOC();
  if (!d || !d.querySelectorAll) return;
  for (const b of d.querySelectorAll("button[data-akey]")) {
    const k = b.getAttribute("data-akey");
    if (k === key || (group && b.getAttribute("data-agroup") === group)) { dress(b); sayWhy(b.closest("[data-acts]")); }
  }
}
const setAttr = (n, k, v) => { if (v) n.setAttribute(k, v); else n.removeAttribute(k); };
// How a button looks now: its own mark, another button of the same idea at work (held), or sent from this phone (held).
function dress(b) {
  const m = markOf(b.getAttribute("data-akey"));
  const held = !m && (groupBusy(b.getAttribute("data-agroup")) || b.__sent);
  const lab = b.querySelector(".pl-btn-l");
  const state = m ? m.state : held ? "held" : "";
  (lab || b).textContent = !m ? b.__label : m.state === "failed" ? w("try_again") : m.text;
  const arrow = b.querySelector(".ico");
  if (state !== "failed") { if (arrow) arrow.remove(); } else if (!arrow) b.insertBefore(glyph("refresh"), b.firstChild); // the bars' buttons draw "again" the same way
  setAttr(b, "data-state", state);
  setAttr(b, "aria-busy", state === "busy" && "true");
  setAttr(b, "aria-disabled", state && state !== "failed" && "true");
  setAttr(b, "title", b.__title);
}
// The line under a row of buttons: why the last press failed, in words, tied to its button.
function sayWhy(box) {
  const p = box && box.querySelector("[data-why]");
  if (!p) return;
  let why = "";
  for (const b of box.querySelectorAll("button[data-akey]")) {
    const m = markOf(b.getAttribute("data-akey"));
    const bad = m && m.state === "failed";
    if (bad) why = m.text;
    setAttr(b, "aria-describedby", bad ? p.id : b.__about);
  }
  p.textContent = why;
  if (why) p.removeAttribute("hidden"); else p.setAttribute("hidden", "");
}
let boxes = 0;
// A row of buttons and the line that says why one failed.
export function actBox(id, ...kids) {
  const box = el("div", { class: "pl-actbox", "data-acts": true }, el("div", { class: "pl-acts" }, kids),
    el("p", { class: "pl-why", id: id ? sid("why", id) : `pl-why-${++boxes}`, "data-why": true, hidden: true }));
  sayWhy(box);
  return box;
}

const DESK = /^(counter|rework|load_builder)$/;
export { canSend };

// Not "done once": a link, a sign-in, a look for news or a test buzz can be pressed again a minute later.
const AGAIN = /^(open|open_url|go|refresh|check_now|signin|connect\w*|claude_signin|push_\w+)$/;

export async function run(ctx, a, btn, o = {}) {
  if (!a) return null;
  if (o.local && o.local(a)) return null;
  if (a.kind === "refresh" && ctx && ctx.isPhone && typeof ctx.refresh === "function") return ctx.refresh();
  if (a.kind === "go" && ctx && ctx.go) { ctx.go(opt(a.args, "place"), a.args || {}); return null; }
  // Counter / Rework / Put it in the builder, pressed anywhere but on Trades itself (there o.local fills the desk)
  if (DESK.test(a.kind) && ctx && ctx.go && opt(a.args, "league")) { toBuilder(ctx, a.args); return null; }
  // a._key names the mark when args hold something private (the GitHub key): it never lands in the marks or the page
  const key = opt(a, "_key") || actionKey(a);
  const group = opt(a, "_key") ? "" : groupOf(a);
  const m = markOf(key);
  if (m && (m.state === "busy" || m.state === "done")) return null;
  if (groupBusy(group)) return null;
  const confirm = opt(a, "confirm");
  if (confirm) {
    const one = group || key;
    if (asking.has(one)) return null;
    asking.add(one);
    let ok = false;
    try { ok = await confirmBox(ctx, Object.assign({ danger: !!opt(a, "danger") }, confirm)); } finally { asking.delete(one); }
    if (!ok) return null;
  }
  const ran = opt(opt(ctx, "view"), "ran");
  const mark = (state, text, more) => { marks.set(key, Object.assign({ state, text, group, t: nowMs(), ran }, more || {})); paint(key, group); };
  mark("busy", opt(a, "wait_text") || w("working"));
  let r = null;
  try {
    const send = Object.assign({}, a, { mark: key }, confirm ? { confirmed: true } : {});
    delete send._key;
    r = await ctx.act(send);
  } catch (e) { r = { ok: false, said: (e && e.message) || w("failed") }; }
  const tell = (text, level) => { if (text && ctx && typeof ctx.toast === "function") ctx.toast(text, { level }); };
  const words = r && (opt(r, "said") || opt(r, "message"));
  if (r && opt(r, "cancelled")) { marks.delete(key); paint(key, group); return null; }
  if (r && (r.ok === false || opt(r, "error"))) {
    const why = words || (typeof opt(r, "error") === "string" && r.error) || w("failed");
    mark("failed", why);
    tell(why, "bad");
  } else {
    const waits = !!r && !!(opt(r, "pending") || opt(r, "busy")); // still at work: the answer comes with a newer view
    const there = !!r && !!opt(r, "opened");                      // only GitHub's page opened: Create there sends it
    const done = (r && opt(r, "label")) || (there && say("finish_github", "Finish on GitHub")) || opt(a, "done_text") || w("done");
    if (!o.quietOk) tell(words || (opt(a, "done_text") || "").replace(/\s*✓\s*$/, ""), waits || there ? "info" : "good");
    // a one-off check (a trade check, an ask), a link, a sign-in or a refresh may be pressed again
    if (o.repeatable || AGAIN.test(a.kind)) {
      marks.delete(key); paint(key, group);
      if (o.late && r && opt(r, "pending")) {
        waiters.set(key, o.late);
        if (late.has(key)) lateResult(key, late.get(key));
      }
    }
    else if (waits) {
      mark("busy", opt(a, "wait_text") || w("working"), { pending: true, done });
      if (late.has(key)) lateResult(key, late.get(key));
    } else mark("done", done);
  }
  late.delete(key);
  if (o.after) o.after(r, marks.get(key) || { state: "done" });
  return r;
}

// What the phone already sent for this action and the crew hasn't answered yet: when, in ms, or {opened} when it only
// opened GitHub's page for it (source.js keeps the list).
const sentAt = (ctx, a) => opt(opt(ctx, "sent") || {}, markId(a)) || 0;

function unhold(key) {
  for (const b of DOC().querySelectorAll("button[data-state=held]")) if (b.__sent && b.getAttribute("data-akey") === key) { b.__sent = 0; dress(b); }
}

// One Action -> one button. o: {kind: "primary"|"quiet"|"danger", local(a) -> handled?, after(r), repeatable, quietOk
// (no toast when it worked: the answer shows on the page), label}
export function actionButton(ctx, a, o = {}) {
  if (!canSend(ctx, a)) return null;
  const kind = o.kind || (opt(a, "danger") ? "danger" : opt(a, "primary") ? "primary" : "quiet");
  const key = opt(a, "_key") || actionKey(a);
  const group = opt(a, "_key") ? "" : groupOf(a);
  const b = el("button", {
    type: "button", class: ["btn", kind, "pl-btn"], "data-akey": key, "data-agroup": group || null, key: "a:" + key,
    "aria-describedby": o.describedBy || null, id: o.id || null,
    on: { click: (ev) => {
      if (ev.currentTarget.getAttribute("aria-disabled") === "true") { ev.preventDefault(); return; }
      run(ctx, a, ev.currentTarget, o);
    } },
  }, el("span", { class: "pl-btn-l" }, o.label || a.label));
  b.__label = o.label || a.label;
  b.__title = opt(a, "aria") || opt(a, "hint") || "";
  b.__about = o.describedBy || "";
  b.__sent = !(o.repeatable || AGAIN.test(a.kind)) && sentAt(ctx, a);
  if (!b.__sent) unhold(key); // the one on screen may still be waiting for an answer that came
  dress(b);
  return b;
}
// A row of an item's actions; the first one is the primary unless it is a danger, a "decline" or one Python asks to draw
// quiet (primary false: nobody said "do it"). o.quiet: none is.
export function actionRow(ctx, actions, o = {}) {
  const list = (actions || []).filter((a) => canSend(ctx, a));
  // what only the Mac can do is a line, never a button that can't work
  const onMac = [...new Set((actions || []).filter((a) => !canSend(ctx, a)).map(macLine).filter(Boolean))].map((t) => el("p", { class: "pl-mac" }, t));
  if (!list.length) return onMac.length ? onMac : null;
  const quiet = (a) => o.quiet || /^(decline|reject|dismiss|remove|office_drop_order|counter|load_builder)$/.test(a.kind)
    || (a.kind === "decide" && opt(a.args, "decision") === "decline") || (a.kind === "offer" && opt(a.args, "accept") === false);
  const sent = o.repeatable ? null : list.filter((a) => !AGAIN.test(a.kind)).find((a) => sentAt(ctx, a));
  return [
    actBox(opt(list[0], "_key") || actionKey(list[0]), list.map((a, i) => actionButton(ctx, a, Object.assign({}, o,
      { kind: o.quiet ? "quiet" : opt(a, "danger") ? "danger" : (i === 0 && !quiet(a) && opt(a, "primary") !== false ? "primary" : "quiet") })))),
    sent ? el("p", { class: "pl-status st-pending" }, opt(sentAt(ctx, sent), "opened") ? say("sent_opened", "Not sent yet: tap Create on GitHub.")
      : fill(say("sent_waiting", "Sent to your crew {when}. Waiting for its answer."), { when: timeText(ctx, null, sentAt(ctx, sent)) }),
    typeof opt(ctx, "clearSent") === "function" ? el("button", { type: "button", class: "pl-link", on: { click: () => {
      for (const a of list) { marks.delete(actionKey(a)); unhold(actionKey(a)); paint(actionKey(a), groupOf(a)); } // the buttons on screen too
      ctx.clearSent(markId(sent));
    } } }, say("sent_again", "Didn’t send it? Try again")) : null) : null,
    ...onMac,
  ];
}

// A radio group the arrow keys move through (the kit's segmented when it has one).
// onChange answers false to put the old choice back (run() has already said why).
export function segmented(ctx, o) {
  const ui = (ctx && ctx.ui) || {};
  if (typeof ui.segmented === "function") {
    try { const s = ui.segmented(Object.assign({}, o, { onChange: async (v) => ((await o.onChange(v)) === false ? { cancelled: true } : null) })); if (s && s.nodeType) return s; } catch (e) { /* local */ }
  }
  const name = o.name || sid("seg", o.label);
  const opts = o.options || [];
  const some = opts.some((x) => x.value === o.value);
  // the group on screen is read from the page (a re-render in place keeps its buttons)
  const paintSeg = (g, v) => {
    for (const b of g.querySelectorAll("[role=radio]")) {
      const on = b.getAttribute("data-value") === v;
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
    }
  };
  const pick = (g, v) => {
    const now = g.querySelector("[aria-checked=true]");
    const prev = now ? now.getAttribute("data-value") : null;
    if (v === prev) return;
    paintSeg(g, v);
    Promise.resolve(o.onChange && o.onChange(v)).then((ok) => { if (ok === false) paintSeg(g, prev); });
  };
  const groupOfBtn = (ev) => ev.currentTarget.closest("[role=radiogroup]");
  return el("div", { class: "pl-seg", role: "radiogroup", "aria-label": o.label, id: name }, opts.map((op, i) => {
    const on = op.value === o.value;
    return el("button", { type: "button", role: "radio", class: "pl-seg-b", "aria-checked": on ? "true" : "false", key: "seg:" + op.value,
      tabindex: on || (!some && i === 0) ? "0" : "-1", "data-value": op.value, title: op.hint || null, on: {
        click: (ev) => pick(groupOfBtn(ev), op.value),
        keydown: (ev) => {
          let j = -1;
          if (ev.key === "ArrowRight" || ev.key === "ArrowDown") j = (i + 1) % opts.length;
          if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") j = (i - 1 + opts.length) % opts.length;
          if (ev.key === "Home") j = 0;
          if (ev.key === "End") j = opts.length - 1;
          if (j < 0) return;
          ev.preventDefault();
          const g = groupOfBtn(ev);
          g.querySelectorAll("[role=radio]")[j].focus();
          pick(g, opts[j].value);
        } } }, op.label);
  }));
}

// A league picker for one-league places (Team, the trade builder): radio buttons, arrow keys.
export function leaguePicker(ctx, view, value, onPick, label, name) {
  const ls = (view && view.leagues) || [];
  if (ls.length < 2) return null;
  return segmented(ctx, { label, name: name || sid("lp", label), value,
    options: ls.map((l) => ({ value: l.key, label: l.name })), onChange: (v) => onPick(v) });
}

// A time from the view model: ms since 1970 or an ISO string (Python sends either). NaN when there is none.
export function msOf(x) {
  if (x == null || x === "") return NaN;
  return typeof x === "number" ? x : Date.parse(String(x));
}
// A time on the viewer's own clock (the view may be hours old, so the screen formats it, never Python's "today").
export function timeText(ctx, text, at) {
  if (text) return text;
  if (at == null || at === "") return "";
  const f = ctx && ctx.ui && ctx.ui.fmt;
  try { return (f && typeof f.when === "function" ? f.when(at) : fmtWhen(at)) || ""; } catch (e) { return ""; }
}
// A builder action (the trade desk, an office question) with what the owner picked: its args, and its phone command made
// from Python's cmd_form / body_form (the screen only puts the picks in the blanks).
export function withPicks(a, args) {
  const out = Object.assign({}, a, { args: Object.assign({}, a.args || {}, args) });
  const vals = {};
  for (const [k, v] of Object.entries(out.args)) vals[k] = Array.isArray(v) ? v.join(",") : v == null ? "" : v;
  if (opt(a, "cmd_form")) out.cmd = fill(a.cmd_form, vals);
  if (opt(a, "body_form")) out.args.body = fill(a.body_form, vals);
  delete out.cmd_form; delete out.body_form;
  return out;
}

export const P = { el, sid, byId, forget, canSend, msOf, timeText, opt, w, say, fill, useWords, withPicks, sportClass, toneOf, levelWord, pct, pctText,
  num, leagueOf, leaguesFor, inLeague, cap, rich, playerName, teamName, injury, pill, verdict, claudeLine, playerChip, playerList, section, countBubble, fold, moreButton, helpTip,
  sampleNote, skeleton, empty, errorBox, listOr, showHere, confirmBox, run, actBox, actionButton, actionRow, actionKey, segmented, leaguePicker };

/* ------------------------------------------------------------------ Today --------------------------------------- */

export const id = "today";
export const title = "Today";
export const icon = "today";

function freshLine(view) {
  const f = view.fresh || {};
  const c = view.crew || {};
  const crew = c.state === "running" || c.state === "error" ? c.text : "";
  const age = opt(f, "banner") ? "" : f.text || "";  // the bar along the top already says how old this is
  if (!age && !crew) return null;
  return el("p", { class: ["pl-fresh", "lv-" + (age ? f.level || "fresh" : c.state)] },
    el("span", { class: "pl-pulse", "aria-hidden": "true" }),
    age ? el("span", {}, age, crew ? " ·" : "") : null,
    crew ? el("span", { class: ["pl-crew", "lv-" + c.state] }, crew) : null);
}

function scoreCard(ctx, view, l, first) {
  const m = l.matchup;
  const hid = sid("mu", l.key);
  const started = m && m.state !== "pre";
  // the card's own name says which site it is and the line under the score says the week, so this one says the sport
  const kicker = String(l.kicker || "").split(" · ").filter((x) => !/^(espn|yahoo)$/i.test(x) && !(m && m.text && m.text.startsWith(x))).join(" · ");
  const head = el("div", { class: "pl-mu-top" },
    el("div", {},
      kicker ? el("p", { class: "pl-kicker label" }, el("span", { class: "dot", "aria-hidden": "true" }), kicker) : null,
      el("h3", { class: "pl-mu-title", id: hid }, l.name)),
    !m ? null : m.state_text ? el("p", { class: ["pl-state label", "st-" + m.state] },
      el("span", { class: "pl-pulse", "aria-hidden": "true" }), m.state_text)
      : started ? null : el("p", { class: "pl-tag label" }, w("projected")));
  let middle;
  if (m) {
    const a = started ? m.me.score : m.me.proj;
    const b = started ? m.them.score : m.them.proj;
    const lead = !started ? "" : +a > +b ? "a" : +b > +a ? "b" : "";
    const wp = pct(m.win_pct);
    const rec = (side) => [side.record, started && side.proj != null ? fill(w("proj"), { x: num(side.proj) }) : ""].filter(Boolean).join(" · ");
    // DOM order is the reading order (my team, my score, theirs); the grid places them. m.said (Python's one spoken
    // sentence for the whole board) hides the board from screen readers when it is there.
    middle = [
      m.said ? el("p", { class: "sr-only" }, m.said) : null,
      el("div", { class: ["pl-board", started ? "" : "proj"], "aria-hidden": m.said ? "true" : null },
        el("div", { class: "t-a" }, el("span", { class: "pl-team", title: m.me.name }, m.me.name), el("span", { class: "pl-rec num" }, rec(m.me))),
        el("div", { class: ["pl-score s-a num", lead === "b" ? "trail" : ""] }, num(a)),
        el("div", { class: "vs", "aria-hidden": "true" }, "–"),
        el("div", { class: "t-b" }, el("span", { class: "pl-team", title: m.them.name }, m.them.name), el("span", { class: "pl-rec num" }, rec(m.them))),
        el("div", { class: ["pl-score s-b num", lead === "a" ? "trail" : ""] }, num(b))),
      m.text ? el("p", { class: "pl-score-note" }, m.text) : null,
      wp != null ? el("div", { class: "pl-win" },
        el("div", { class: "pl-win-row" }, el("span", {}, m.win_label, first ? helpTip(ctx, view, "winprob") : null), el("strong", { class: "num" }, pctText(m.win_pct))),
        el("div", { class: "pl-track", "aria-hidden": "true" }, el("div", { class: "pl-fill", style: { "--p": `${wp}%` } }))) : null,
    ];
  } else {
    const p = l.paused || {};
    middle = el("div", { class: "pl-paused" },
      el("p", { class: "pl-paused-big" }, l.paused ? p.title : l.matchup_text),
      (l.paused && p.text) || l.error ? el("p", {}, (l.paused && p.text) || l.error) : null);
  }
  const foot = el("div", { class: "pl-mu-foot" },
    el("p", {}, l.odds && l.odds.text ? l.odds.text : [l.team.record, l.team.rank_text].filter(Boolean).join(" · ")),
    l.house && l.house.text ? el("p", { class: "pl-goal", title: l.house.text }, el("span", { class: "pl-word label" }, w("goal")), " ", l.house.text) : null,
    el("div", { class: "pl-acts" },
      el("button", { type: "button", class: "btn quiet pl-btn", on: { click: () => ctx.go && ctx.go("team", { league: l.key }) },
        "aria-describedby": hid }, el("span", { class: "pl-btn-l" }, w("see_lineup")))));
  return el("li", { class: ["pl-card pl-mu", sportClass(l.sport)], "data-league": l.key, "aria-labelledby": hid }, head, middle, foot);
}

// an offer whose time ran out since this view was built is no longer waiting
const ranOut = (it) => { const e = opt(opt(it, "offer"), "expires"); return !!e && e.at != null && msOf(e.at) <= Date.now(); };
function needItem(ctx, view, it) {
  const lg = leagueOf(view, it.league);
  const tid = sid("need", it.id);
  const bad = toneOf(it.level) === "bad";
  return el("li", { class: ["pl-need", "pl-tone-" + toneOf(it.level)], "data-id": it.id, "aria-labelledby": tid },
    el("p", { class: "pl-need-k" },
      lg ? el("span", { class: ["dot", sportClass(lg.sport)], "aria-hidden": "true" }) : null,
      bad && levelWord(it) ? el("span", { class: "pl-need-u" }, levelWord(it), " · ") : el("span", { class: "sr-only" }, levelWord(it), " "),
      [it.kind_text, lg ? lg.name : it.league_name].filter(Boolean).join(" · ")),
    el("p", { class: "pl-need-t", id: tid }, it.title),
    opt(it, "doubt") ? el("p", { class: "pl-doubt" }, it.doubt) : null,
    it.text ? el("p", { class: "pl-need-x" }, it.text) : null,
    it.why ? el("p", { class: "pl-need-x" }, cap(it.why)) : null,
    claudeLine(opt(it, "verdict"), opt(opt(it, "claude"), "risk")),
    it.status_text ? el("p", { class: ["pl-status", "st-" + (it.status || "")] }, it.status_text) : null,
    actionRow(ctx, it.actions));
}

// One thing the crew did: what, then who, where and when. "Casey changed your lineup" under "Casey" says it once.
function didLine(ctx, view, ln) {
  const lg = leagueOf(view, ln.league);
  const own = ln.who && String(ln.text).startsWith(ln.who + " ") ? String(ln.text).replace(ln.who + " ", "") : ln.text;
  const parts = opt(ln, "parts") || []; // each log line of a group ("4 times")
  return el("li", { class: ["pl-did", "pl-tone-" + toneOf(ln.level)] },
    el("p", { class: "pl-did-t" }, rich(cap(own))),
    el("p", { class: "pl-did-w" }, [ln.who, lg ? lg.name : ln.league_name].filter(Boolean).join(" · "), ln.who || lg ? " · " : "",
      el("time", { datetime: ln.at || null }, timeText(ctx, null, ln.at))),
    parts.length > 1 ? fold({ class: "small", title: fill(say("each_one", "All {n} changes"), { n: parts.length }) },
      el("ul", { class: "pl-plain" }, parts.map((x) => el("li", {}, rich(x.text), " ", el("span", { class: "pl-muted" }, timeText(ctx, null, x.at)))))) : null);
}

// The front office's game plan (view.plan, the office's plan card): Today and the Front office both draw it. o.more: what
// the Front office adds under it (the whole plan, folded).
export function planCard(ctx, plan, o = {}) {
  if (!plan) return null;
  const tid = sid("plan", o.where || "today");
  const meta = [plan.label, timeText(ctx, null, plan.at)].filter(Boolean).join(" · ");
  return el("section", { class: "pl-card pl-plan", "aria-labelledby": tid },
    el("div", { class: "pl-sec-h" }, el("h2", { class: "pl-h label", id: tid }, w("game_plan")),
      meta ? el("span", { class: "pl-sec-meta" }, meta) : null),
    plan.headline ? el("p", { class: "pl-plan-h" }, rich(plan.headline)) : null,
    plan.highlight ? el("p", { class: "pl-plan-hi" }, plan.highlight) : null,
    (plan.lines || []).length ? el("ul", { class: "pl-plan-list" }, plan.lines.map((t) =>
      el("li", {}, el("span", { class: "dot", "aria-hidden": "true" }), el("span", {}, rich(t))))) : null,
    o.more || null,
    o.go ? el("div", { class: "pl-acts" }, el("button", { type: "button", class: "btn quiet pl-btn",
      on: { click: () => ctx.go && ctx.go("office") } }, el("span", { class: "pl-btn-l" }, plan.open_label))) : null);
}

// The week's recap, folded: a block per league ("**My league**" starts one), side by side when there is room.
function recapFold(recap) {
  const blocks = [];
  for (const raw of recap.lines || []) {
    const t = String(raw).trim();
    if (!t) continue;
    const h = /^\*\*([^*]+)\*\*:?$/.exec(t);
    if (h || !blocks.length) blocks.push({ h: h ? h[1] : "", items: [] });
    if (!h) blocks[blocks.length - 1].items.push(t.replace(/^[-•]\s*/, ""));
  }
  return fold({ class: "pl-card pl-recap", id: "pl-today-recap", title: el("h2", { class: "pl-h label" }, recap.title || w("recap")) },
    el("div", { class: "pl-recap-g" }, blocks.map((b) => el("div", {}, b.h ? el("h3", { class: "pl-recap-h" }, b.h) : null,
      el("ul", { class: "pl-plain" }, b.items.map((t) => el("li", {}, rich(t))))))));
}

// Once, the first time the app is opened: what each place is for. One line when something waits, and on the phone.
function welcome(ctx, short) {
  const st = opt(ctx, "state");
  if (!st || typeof st.get !== "function" || st.get("welcomed")) return null;
  const gotIt = el("button", { type: "button", class: ["btn pl-btn", short ? "quiet" : "primary"], on: { click: () => { st.set("welcomed", true); ctx.rerender("pl-h1-today"); } } },
    el("span", { class: "pl-btn-l" }, say("got_it", "Got it")));
  if (short) return el("div", { class: "pl-card pl-nudge", key: "welcome", role: "group", "aria-label": say("welcome_title", "Welcome to your crew") },
    el("p", {}, say("welcome_short", "Welcome to your crew! Settings is where you choose how much it may do by itself.")), el("div", { class: "pl-acts" }, gotIt));
  const places = [["team", w("team_h1"), say("welcome_team", "your lineup, pickups and the standings")],
    ["trades", w("trades_h1"), say("welcome_trades", "trade ideas, offers, and a builder to check your own")],
    ["office", w("office_h1"), say("welcome_office", "the desks that plan your week, and a box to ask them anything")],
    ["settings", w("settings_h1"), say("welcome_settings", "how much the crew may do by itself, sign-ins and help")]];
  return el("section", { class: "pl-card pl-welcome", "aria-labelledby": "pl-today-welcome", key: "welcome" },
    el("h2", { class: "pl-h2", id: "pl-today-welcome" }, say("welcome_title", "Welcome to your crew")),
    el("p", { class: "pl-muted" }, say("welcome_text", "Today shows what needs you and how your games stand. The other places:")),
    el("ul", { class: "pl-welcome-l" }, places.map(([to, name, what]) => el("li", {},
      el("button", { type: "button", class: "pl-link", on: { click: () => ctx.go && ctx.go(to) } }, name), " ", el("span", {}, what)))),
    el("div", { class: "pl-acts" }, gotIt));
}
// On a phone while no phone gets buzzes yet.
function buzzNudge(ctx, view) {
  const st = opt(ctx, "state");
  const push = opt(opt(view, "settings") || {}, "push");
  if (!ctx || !ctx.isPhone || !push || (opt(push, "subs") || []).length || !st || st.get("no_buzz")) return null;
  return el("div", { class: "pl-card pl-nudge", key: "nudge" }, el("p", {}, w("push_offer")),
    el("div", { class: "pl-acts" },
      el("button", { type: "button", class: "btn pl-btn", on: { click: () => ctx.go && ctx.go("settings", { see: "pl-set-push" }) } }, el("span", { class: "pl-btn-l" }, say("turn_on_buzzes", "Turn on buzzes"))),
      el("button", { type: "button", class: "btn quiet pl-btn", on: { click: () => { st.set("no_buzz", true); ctx.rerender("pl-h1-today"); } } }, el("span", { class: "pl-btn-l" }, w("not_now")))));
}

// "No leagues yet" with the way to Settings (the go action is the shell's own navigation, so it has no cmd).
// told: the page already says what went wrong, with its button (Today's Needs you).
export function noLeagues(ctx, view, told) {
  // signed out isn't the same as never set up: say what went wrong, with the button that fixes it
  const out = ((view && opt(view, "needs_you")) || []).find((x) => x.kind === "signin" && (x.actions || []).length);
  const err = ((view && opt(view, "errors")) || [])[0];
  if (out && err && told) return empty(ctx, w("unread_title"), say("unread_then", "Your games show here once you’re signed in."));
  if (out && err) return empty(ctx, w("unread_title"), err, out.actions[0]);
  return empty(ctx, w("no_leagues_title"), w("no_leagues_text"), { kind: "go", args: { place: "settings" }, label: w("open_settings") });
}

export function render(view, ctx) {
  useWords(view, ctx);
  const root = el("div", { class: "pl pl-at-today", "data-place": "today" });
  root.appendChild(el("header", { class: "pl-head" }, el("h1", { class: "pl-h1", id: "pl-h1-today", tabindex: "-1" }, w("today_h1") || title),
    view ? freshLine(view) : null, sampleNote(view)));
  if (!view) { root.appendChild(skeleton(ctx, 6)); return root; }
  if (opt(view, "error") && !opt(view, "leagues")) { root.appendChild(errorBox(ctx, view.error)); return root; }

  // Read in this order: what needs you, the games, what the crew did, the plan, the recap. Wide windows put the games and
  // the plan on the left, what needs you and the crew's log on the right.
  const needs = view.needs_you === undefined ? undefined : (view.needs_you || []).filter((it) => inLeague(ctx, it.league) && !ranOut(it));
  const waits = !!(needs && needs.length);
  const intro = [welcome(ctx, waits || ctx.isPhone), buzzNudge(ctx, view)].filter(Boolean);
  if (!waits) root.append(...intro); // what waits for an answer is always read first
  const board = el("div", { class: ["pl-today", needs && needs.length < 2 ? "few" : ""] });
  root.appendChild(board);
  // An alert that Needs you asks about too (a sign-in) is said once: the shell leaves its banners off this page.
  const asked = (a) => a.action && (needs || []).some((it) => (it.actions || []).some((x) => x.kind === a.action.kind));
  const told = (view.alerts || []).length > 0 && view.alerts.every(asked);
  board.appendChild(el("div", { class: "in-needs pl-stack" }, el("div", { class: "pl-card", "data-alerts": told ? "1" : null }, section({ title: w("needs_you"), id: "pl-today-needs", count: needs && needs.length, countWord: w("waiting") },
    listOr(ctx, needs, { class: "pl-needs", label: w("needs_you"), good: true, emptyTitle: w("needs_empty_title"), emptyText: w("needs_empty_text") },
      (it) => needItem(ctx, view, it)))), waits ? intro : null));

  const ls = leaguesFor(view, ctx);
  board.appendChild(el("div", { class: "in-week" }, section({ title: w("this_week"), id: "pl-today-week" },
    view.leagues === undefined ? skeleton(ctx, 3)
      : !ls.length ? noLeagues(ctx, view, true)
        : el("ul", { class: ["pl-grid pl-mu-grid", ls.length === 1 ? "one" : ""], "aria-label": w("your_matchups") }, ls.map((l, i) => scoreCard(ctx, view, l, i === 0))))));

  const did = view.did === undefined ? undefined : (view.did || []).filter((ln) => inLeague(ctx, ln.league));
  const decided = (opt(view, "decided") || []).filter((x) => inLeague(ctx, opt(x, "league")));
  board.appendChild(el("div", { class: "pl-card in-did" }, section({ title: w("crew_did"), id: "pl-today-did" },
    listOr(ctx, did && did.slice(0, 12), { class: "pl-log", label: w("crew_did"), emptyTitle: w("did_empty_title"), emptyText: view.ran ? w("did_empty_text") : (view.fresh || {}).text || "" },
      (ln) => didLine(ctx, view, ln))),
  decided.length ? fold({ id: "pl-today-decided", title: say("decided", "What you answered"), count: decided.length, countWord: say("answers_word", "answers") },
    el("ul", { class: "pl-log" }, decided.map((x) => el("li", { class: "pl-ans" }, el("p", { class: "pl-did-t" }, x.title),
      el("p", { class: "pl-did-w" }, [x.status_text, opt(x, "league_name"), timeText(ctx, null, opt(x, "decided"))].filter(Boolean).join(" · ")))))) : null));
  const pc = planCard(ctx, view.plan, { go: true });
  if (pc) { pc.classList.add("in-plan"); board.appendChild(pc); } else board.classList.add("no-plan");
  if (view.recap) root.appendChild(recapFold(view.recap));
  return root;
}

export default { id, title, icon, render };
