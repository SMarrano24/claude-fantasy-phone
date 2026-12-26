// Settings: the crew's switches (lineups, pickups, trades, who makes the moves, background checks), sign-ins (ESPN, Yahoo, and
// Claude's status), the phone (its link, notifications, the GitHub key, Lock this iPhone), the look, help and about.
// Everything is view.settings / view.help_terms, in Python's words. What has no crew
// command can't be changed from the phone: there it shows as text. The GitHub key's box belongs to the shell
// (ctx.ui.device): the key never reaches this file, the view model or Python.
import { P } from "./today.js";

const { el, sid, byId, canSend, section, fold, pill, sampleNote, skeleton, errorBox, actBox, actionRow, actionButton, run, segmented, empty, w, say, fill, opt,
  useWords, withPicks } = P;

export const id = "settings";
export const title = "Settings";
export const icon = "settings";

let glossaryQ = "";

/* ---------------------------------------------- the crew's switches --------------------------------------------- */
// What is chosen, in words (the phone can't change it).
function asText(label, op, note) {
  return el("li", { class: "pl-set" },
    el("p", { class: "pl-set-l" }, label),
    el("p", {}, el("span", { class: "pl-word label" }, op ? op.label : ""), op && op.hint ? " " + op.hint : ""),
    el("p", { class: "pl-muted pl-small" }, note));
}

// One crew control: a radio group; an option may carry its own confirm box (handing a step to the crew asks first).
function control(ctx, c) {
  const hid = sid("set", c.key, "hint");
  if (!canSend(ctx, c.action)) return asText(c.label, c.options.find((x) => x.value === c.value), w("mac_only"));
  const send = async (value) => {
    const op = c.options.find((x) => x.value === value);
    const a = Object.assign(withPicks(c.action, { value }), { label: op.label }, op.confirm ? { confirm: Object.assign({ careful: true }, op.confirm) } : {}); // starts on "no"
    const r = await run(ctx, a, null, { repeatable: true });
    return !(r === null || (r && (r.ok === false || opt(r, "cancelled")))); // null: said no in the confirm box
  };
  return el("li", { class: "pl-set" },
    el("p", { class: "pl-set-l" }, c.label),
    segmented(ctx, { label: c.label, name: sid("set", c.key), value: c.value, options: c.options, onChange: send, describedBy: hid }),
    c.hint ? el("p", { class: "pl-muted pl-small", id: hid }, c.hint) : null,
    c.note ? el("p", { class: "pl-need-x" }, c.note) : null);
}

// The check every half hour by itself, whatever is open. Only the Mac can turn it on or off.
function schedule(ctx, s) {
  const c = opt(s, "schedule");
  if (!c || (ctx && ctx.isPhone) || (s.crew || []).some((x) => x.key === "schedule")) return null;
  return control(ctx, { key: "schedule", label: say("schedule", "Background checks"), value: c.on ? "on" : "off", hint: c.text, note: null,
    options: [{ value: "on", label: say("on", "On") }, { value: "off", label: say("off", "Off") }],
    action: { kind: "set_setting", args: { key: "schedule" }, label: say("schedule", "Background checks"), wait_text: w("working") } });
}

/* ---------------------------------------------- the crew's health ----------------------------------------------- */
// settings.health: {text, items: [{name, state: ok|warn|bad, state_text, text}]}
function health(s) {
  const h = opt(s, "health");
  if (!h) return null;
  return el("div", { class: "pl-card" }, section({ title: say("health", "Crew health"), id: "pl-set-health" },
    opt(h, "text") ? el("p", { class: "pl-muted" }, h.text) : null,
    el("ul", { class: "pl-list pl-signins" }, (opt(h, "items") || []).map((x) => el("li", { class: "pl-signin", "data-id": x.name },
      el("p", { class: "pl-set-l" }, x.name), pill(x.state_text, { ok: "good", warn: "warn", bad: "bad" }[x.state]), opt(x, "text") ? el("p", { class: "pl-muted" }, x.text) : null)))));
}

/* ---------------------------------------------- the leagues ---------------------------------------------------- */
function leagues(view) {
  const ls = opt(view, "leagues") || [];
  if (!ls.length) return null;
  return el("div", { class: "pl-card" }, section({ title: say("your_leagues", "Your leagues"), id: "pl-set-leagues", count: ls.length, countWord: say("leagues_word", "leagues") },
    el("ul", { class: "pl-list pl-steps" }, ls.map((l) => el("li", { class: P.sportClass(l.sport) }, el("span", { class: "dot", "aria-hidden": "true" }), el("span", {}, l.name), " ",
      el("span", { class: "pl-muted" }, String(l.kicker || "").split(" · ").slice(0, 2).join(" · "))))),
    el("p", { class: "pl-muted pl-small" }, say("add_league", "To watch another league, ask Claude to add it."))));
}

/* ---------------------------------------------- sign-ins -------------------------------------------------------- */
function copyButton(text) {
  return el("button", { type: "button", class: "btn quiet pl-btn", on: { click: async (ev) => {
    const l = ev.currentTarget.querySelector(".pl-btn-l");
    try { await navigator.clipboard.writeText(text); l.textContent = w("copied"); } catch (e) { l.textContent = w("copy_fail"); }
  } } }, el("span", { class: "pl-btn-l" }, w("copy_cmd")));
}

/* When ESPN's sign-in window doesn't work (the Mac only): its two sign-in values, pasted by hand. They go straight to the
   Mac's private ESPN file. The button's own action carries nothing (its mark is a fixed name), so what was pasted is never in
   the page's marks, an answer or a log; the boxes are emptied as soon as it's saved. */
async function saveEspn(ctx) {
  const s2 = byId("pl-espn-s2"), swid = byId("pl-espn-swid");
  if (!s2 || !swid) return { ok: false, said: w("failed") };
  const r = await ctx.act({ kind: "espn_paste", args: { espn_s2: s2.value, swid: swid.value } }) || {};
  const wrong = r.ok === false ? (opt(r, "box") === "SWID" ? swid : opt(r, "box") ? s2 : null) : null;
  for (const f of [s2, swid]) { if (f === wrong) f.setAttribute("aria-invalid", "true"); else f.removeAttribute("aria-invalid"); }
  if (r.ok !== false) { for (const f of [s2, swid]) { f.value = ""; P.forget(f); } } else if (wrong) wrong.focus();
  return r;
}
function espnPaste(ctx) {
  const box = (id, label, hint) => el("div", { class: "pl-field" }, el("label", { for: id }, label, " ", el("span", { class: "pl-muted" }, hint)),
    el("input", { type: "password", id, class: "pl-text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", "aria-describedby": "pl-espn-how" }));
  const act = { kind: "espn_paste", args: {}, label: say("paste_save", "Save this sign-in"), wait_text: say("paste_saving", "Saving…"), _key: "espn-paste" };
  return fold({ id: "pl-espn-paste", class: "small", title: say("paste_title", "Sign-in window not working? Paste it in instead") },
    el("div", { id: "pl-espn-how" },
      el("p", {}, say("paste_how", "In your web browser, sign in at espn.com. Then find its cookies. In Safari: Develop menu, Show Web Inspector, Storage, Cookies. In Chrome: View menu, Developer, Developer Tools, Application, Cookies. Copy the values named espn_s2 and SWID into these boxes.")),
      el("p", {}, say("paste_private", "They work like a password: don’t share them. They’re kept in a private folder on this Mac. If your crew also runs in the cloud, it gets a locked copy, as with any sign-in."))),
    box("pl-espn-s2", "espn_s2", say("paste_s2_hint", "(the very long one)")),
    box("pl-espn-swid", "SWID", say("paste_swid_hint", "(starts with a curly bracket)")),
    actBox("espn-paste", actionButton(Object.assign({}, ctx, { act: () => saveEspn(ctx) }), act, { kind: "primary", repeatable: true })));
}

function signins(ctx, s) {
  const tone = { connected: "good", expired: "bad", off: "muted" };
  // Disconnect is quiet here: its confirm box carries the warning
  const row = (state, x, more, under) => el("li", { class: ["pl-signin", "st-" + state], "data-id": x.name },
    el("p", { class: "pl-set-l" }, x.name), pill(x.state_text, tone[state] || "warn"),
    x.text ? el("p", { class: "pl-muted" }, x.text) : null, more,
    actionRow(ctx, x.actions, { repeatable: true, quiet: state === "connected" }), under || null);
  const cl = opt(s, "claude");
  const mac = !(ctx && ctx.isPhone);
  return el("div", { class: "pl-card" }, section({ title: w("signins"), id: "pl-set-signins" },
    el("ul", { class: "pl-list pl-signins" },
      (s.signins || []).map((x) => row(x.state, x, null, x.site === "espn" && mac ? espnPaste(ctx) : null)),
      !cl ? null : row(cl.ok ? "connected" : "expired", cl, [cl.cmd ? el("p", {}, el("code", { class: "pl-code" }, cl.cmd)) : null, cl.cmd && mac ? copyButton(cl.cmd) : null])),
    mac || [...(s.signins || []), cl].some((x) => x && (x.actions || []).some((a) => opt(a, "mac"))) ? null : el("p", { class: "pl-muted pl-small" }, w("mac_only"))));
}

/* ---------------------------------------------- the phone ------------------------------------------------------- */
// This iPhone's own notifications (the page asks iOS; only the crew command leaves the phone, through ctx.act).
// need_home | unsupported | blocked | off | pending (the crew doesn't have it yet) | on | problem
let here = null;
let checking = false;
export function _reset() { here = null; checking = false; glossaryQ = ""; allWords = false; } // tests
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("slow")), ms))]);
const standalone = () => navigator.standalone === true || !!(globalThis.matchMedia && matchMedia("(display-mode: standalone)").matches);
const canPush = () => "serviceWorker" in navigator && "PushManager" in globalThis && "Notification" in globalThis;
async function subId(endpoint) { // the same short id Python keeps (push.py): the first 12 letters of its SHA-256
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
}
async function pushState(subs) {
  if (!standalone()) return "need_home";
  if (!canPush()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const reg = await within(navigator.serviceWorker.ready, 10000);
  const sub = await within(reg.pushManager.getSubscription(), 10000);
  if (!sub) return "off";
  return subs.includes(await subId(sub.endpoint)) ? "on" : "pending";
}
function look4push(ctx, subs) {
  if (checking) return;
  checking = true;
  pushState(subs).catch(() => "problem").then((st) => {
    checking = false;
    if (here === "problem" && st === "off") return; // what went wrong stays until the next try
    if (st !== here) { here = st; if (ctx && ctx.rerender) ctx.rerender(); }
  });
}
// One tap: iOS asks (only from a tap), this iPhone subscribes with the crew's public key, and the crew command carries
// the subscription. It never goes into the page or a button's mark (_key).
async function turnOn(ctx, push, action) {
  let sub = null;
  try {
    if (await Notification.requestPermission() !== "granted") { here = "blocked"; return { ok: false, said: w("push_blocked") }; }
    const reg = await within(navigator.serviceWorker.ready, 10000);
    const raw = atob(push.key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(push.key.length / 4) * 4, "="));
    sub = await within(reg.pushManager.getSubscription(), 10000) || await within(reg.pushManager.subscribe({ userVisibleOnly: true,
      applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) }), 20000);
  } catch (e) { here = "problem"; return { ok: false, said: w("push_problem") }; }
  const a = withPicks(action, { sub: JSON.stringify(sub.toJSON ? sub.toJSON() : sub) });
  delete a.args.sub;
  here = "pending";
  return ctx.act(a);
}
function pushHere(ctx, s) {
  const n = s.phone.notifications || {};
  const push = opt(s, "push") || {};
  look4push(ctx, push.subs || []);
  const words = { need_home: w("push_need_home"), unsupported: w("push_unsupported"), blocked: w("push_blocked"), off: w("push_offer"),
    pending: w("push_pending"), on: w("push_here_on"), problem: w("push_problem") };
  const ask = here === "off" || here === "pending" || here === "problem";
  const own = Object.assign({}, n.on_action, { _key: "push_on:here" });
  const viaPhone = Object.assign({}, ctx, { isPhone: true, act: () => turnOn(ctx, push, n.on_action) });
  return [
    el("p", { role: "status" }, words[here] || w("push_checking")),
    ask ? (push.key ? actBox("push-on", actionButton(viaPhone, own, { kind: "primary", repeatable: true, after: () => ctx.rerender && ctx.rerender() }))
      : el("p", { class: "pl-muted" }, w("push_no_key"))) : null,
  ];
}

function phone(ctx, s) {
  const ph = opt(s, "phone");
  if (!ph) return null;
  const n = ph.notifications || {};
  const onPhone = !!(ctx && ctx.isPhone);
  return el("div", { class: "pl-card" }, section({ title: w("phone"), id: "pl-set-phone" },
    onPhone ? null : el("p", {}, ph.text),
    ph.url && !onPhone ? el("p", {}, el("a", { href: ph.url, target: "_blank", rel: "noopener noreferrer", class: "pl-out-link" }, w("open_phone"),
      el("span", { "aria-hidden": "true" }, " ↗"), el("span", { class: "sr-only" }, " " + w("opens_outside")))) : null,
    el("div", { class: "pl-sub" }, el("h3", { class: "pl-h label", id: "pl-set-push", tabindex: "-1" }, w("notifications")),
      onPhone ? pushHere(ctx, s) : null,
      n.text && !(onPhone && n.state === "off") ? el("p", {}, pill(n.state_text, n.state === "on" ? "good" : "muted"), " ", n.text) : null, // "open the phone app…" is for the Mac
      onPhone ? actionRow(ctx, n.actions) : null))); // the test and turn-off are crew commands: the phone sends them
}

/* ---------------------------------------------- the look, help, about ------------------------------------------- */
function look(ctx) {
  const t = opt((ctx && ctx.ui) || {}, "theme");
  const get = () => (t && t.get ? t.get() : (typeof localStorage !== "undefined" && localStorage.getItem("cf-theme")) || "system");
  const set = (v) => {
    if (t && t.set) { t.set(v); return true; }
    try { localStorage.setItem("cf-theme", v); } catch (e) { /* private mode */ }
    const r = document.documentElement;
    if (v === "system") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", v);
    return true;
  };
  return el("div", { class: "pl-card" }, section({ title: w("look"), id: "pl-set-look" },
    segmented(ctx, { label: w("look_label"), name: "pl-set-theme", value: get() || "system",
      options: [{ value: "system", label: w("look_system") }, { value: "light", label: w("look_light") }, { value: "dark", label: w("look_dark") }],
      onChange: set })));
}

// The words people look up most, one tap each.
const COMMON = ["proj", "flex", "value", "winprob", "q", "locked"];
let allWords = false;
function help(ctx, terms) {
  const list = Object.entries(terms || {}).map(([k, v]) => ({ k, title: v.title, text: v.text, why: v.why }))
    .sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
  if (!list.length) return el("div", { class: "pl-card" }, section({ title: w("help"), id: "pl-set-help" }, empty(ctx, w("no_help"), "")));
  // a word typed in full ("value") shows its own entry first of all; the rest of the matches follow
  const hit = (x) => { const q = glossaryQ.trim().toLowerCase(); return q ? `${x.title} ${x.text}`.toLowerCase().includes(q) : allWords; };
  const rows = list.map((x) => el("div", { class: "pl-gloss-row", key: x.k, "data-term": x.k, hidden: !hit(x) },
    el("dt", { id: sid("term", x.k) }, x.title), el("dd", { class: "pl-muted" }, x.text, x.why ? " " + x.why : "")));
  const search = el("input", { type: "search", id: "pl-set-gloss-q", class: "pl-text", "aria-controls": "pl-set-gloss", autocomplete: "off",
    on: { input: (ev) => { glossaryQ = ev.currentTarget.value; filter(); } } });
  // in place, so the keyboard stays where it is
  const filter = () => {
    const box = byId("pl-set-gloss"); if (!box) return;
    let n = 0;
    for (const r of box.querySelectorAll("[data-term]")) {
      const on = hit(list.find((x) => x.k === r.getAttribute("data-term")));
      if (on) { n += 1; r.removeAttribute("hidden"); } else r.setAttribute("hidden", "");
    }
    show("pl-set-gloss-none", !n && !!glossaryQ.trim());
    const b = byId("pl-set-gloss-all");
    if (b) { b.setAttribute("aria-expanded", allWords ? "true" : "false"); b.querySelector(".pl-btn-l").textContent = allText(); }
  };
  const show = (id, on) => { const x = byId(id); if (!x) return; if (on) x.removeAttribute("hidden"); else x.setAttribute("hidden", ""); };
  const allText = () => (allWords ? say("hide_words", "Hide the list") : fill(say("all_words", "Show all {n} words"), { n: list.length }));
  const ask = (text, all) => { const b = byId("pl-set-gloss-q"); glossaryQ = text; allWords = all; if (b) { b.value = text; P.forget(b); } filter(); };
  search.value = glossaryQ;
  return el("div", { class: "pl-card pl-help" }, section({ title: w("help"), id: "pl-set-help" },
    el("div", { class: "pl-field" }, el("label", { for: "pl-set-gloss-q" }, w("find_word")), search),
    el("div", { class: "pl-words", role: "group", "aria-label": say("common_words", "Common words") }, COMMON.map((k) => list.find((x) => x.k === k)).filter(Boolean).map((x) =>
      el("button", { type: "button", class: "pl-word-b", key: "word:" + x.k, on: { click: () => ask(x.title, false) } }, x.title)),
    el("button", { type: "button", class: "btn quiet pl-btn", id: "pl-set-gloss-all", "aria-expanded": allWords ? "true" : "false", "aria-controls": "pl-set-gloss", on: { click: () => ask("", !allWords) } },
      el("span", { class: "pl-btn-l" }, allText()))),
    el("dl", { class: "pl-gloss", id: "pl-set-gloss" }, rows),
    el("p", { class: "pl-muted", id: "pl-set-gloss-none", role: "status", hidden: !glossaryQ.trim() || list.some(hit) }, w("no_match"))));
}

export function render(view, ctx) {
  useWords(view);
  const root = el("div", { class: "pl pl-at-settings", "data-place": "settings" });
  const see = opt(opt(ctx, "params") || {}, "see"); // a button elsewhere that means one part of this page: go to it, once
  if (see && /^pl-set-/.test(see) && view) { delete ctx.params.see; setTimeout(() => P.showHere(ctx, see), 80); }
  root.appendChild(el("header", { class: "pl-head" }, el("h1", { class: "pl-h1", id: "pl-h1-settings", tabindex: "-1" }, w("settings_h1") || title), sampleNote(view)));
  if (!view) { root.appendChild(skeleton(ctx, 6)); return root; }
  const s = opt(view, "settings");
  if (s === undefined) { root.appendChild(skeleton(ctx, 6)); return root; }
  if (!s || s.error) { root.appendChild(errorBox(ctx, (s && s.error) || w("problem"))); return root; }

  const grid = el("div", { class: "pl-grid pl-set-grid" });
  const left = el("div", { class: "pl-stack" });
  const right = el("div", { class: "pl-stack" });
  grid.append(left, right);
  root.appendChild(grid);

  const put = (side, ...nodes) => { for (const n of nodes) if (n) side.appendChild(n); };
  put(left, el("div", { class: "pl-card" }, section({ title: w("crew"), id: "pl-set-crew" },
    opt(s, "crew_text") ? el("p", { class: "pl-muted" }, s.crew_text) : null,
    el("ul", { class: "pl-list pl-sets" }, (s.crew || []).map((c) => control(ctx, c)), schedule(ctx, s)),
    // how fair trades must be is chosen where it is used
    el("p", { class: "pl-small" }, el("button", { type: "button", class: "pl-link", on: { click: () => ctx && ctx.go && ctx.go("trades") } },
      say("fair_in_trades", "How fair trades must be is set on Trades"))))), health(s), leagues(view));
  // this device's own pieces (the phone only): the GitHub key and Lock this iPhone
  const dev = ctx && ctx.ui ? opt(ctx.ui, "device") : null;
  const lock = dev && opt(dev, "lockPhone") ? dev.lockPhone(ctx) : null;
  put(right, signins(ctx, s), phone(ctx, s), dev && opt(dev, "githubKey") ? dev.githubKey(ctx) : null, lock ? el("div", { class: "pl-acts" }, lock) : null,
    look(ctx));
  put(root, help(ctx, opt(view, "help_terms")), el("div", { class: "pl-card" }, section({ title: w("about"), id: "pl-set-about" },
    el("p", {}, el("span", { class: "pl-set-l" }, w("app_name")), " ", el("span", { class: "num" }, view.version)),
    opt(s, "about") ? [el("p", { class: "pl-muted" }, s.about.text), el("p", { class: "pl-muted pl-small" }, s.about.where_text)] : null)));
  return root;
}

export default { id, title, icon, render };
