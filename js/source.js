/* Where the page gets its view and sends its taps. Three sources, one interface:
     src.kind                      'mac' | 'phone' | 'stub'
     await src.load()              -> view (or throws a SourceError {code, message})
     await src.act(action)         -> {ok, message?, done_text?, open_url?, opened?, cancelled?}
     src.onUpdate(fn)              fn(view) whenever a newer view arrives; returns an unsubscribe function
     await src.refresh(manual)     look for news now -> {changed, message}
     src.receive(view)             (mac) a view the window pushed; an empty one is ignored
     src.status()                  {offline, stale, at, error, retryIn}   (the shell's banners read this)
   mac:   window.pywebview.api.view() and .act(kind, args); the window pushes new views by calling window.CF.update(view).
   phone: the locked data (data2.json, the packed one, or data1.json), unlocked with crypt.js (the ctm1 lock). Taps become GitHub issues whose title is the Action's cmd:
          straight through GitHub's API with Sam's own limited key (Settings), or, without one, GitHub's prefilled
          "new issue" page like v3. Checks every 2 min while open, on return, when back online; retries a failed check
          sooner (15 s, 30 s, 1 min, 2 min). The last good (still locked) data is kept on the phone (cf-env), so a
          bad connection shows the last copy with a banner, never a blank screen. When this phone already has the key, that
          copy is drawn at once and the newest one is fetched behind it. A download that doesn't open with the right key is
          a bad download (the copy stays); only a file with another salt means the owner chose a new code.
   Nothing waits for ever: 10 s for the window's view, 30 s for a press in the window, 8 s for an answer with the data,
   15 s for GitHub.
   stub:  web/stub/view.json; taps answer after 600 ms (?fail=1 makes them fail, ?tick=N re-sends the view every N s).
   pickKind(): ?src=mac|phone|stub wins; ?stub=1 or file: is stub; pywebview is mac; a github.io page is phone. */
import * as crypt from './crypt.js';
import { markId } from './ui/action.js';

export const REPO = 'SMarrano24/claude-fantasy';   // the crew repo: only issues by its owner are run (crew.yml)
const ISSUE_BODY = 'Sent from the Claude Fantasy phone app. Your cloud crew does it in about a minute, answers here and closes this.';
const SENT = 'cf-sent', ENV = 'cf-env';
const EVERY = 120000, FAST = 30000, BACKOFF = [15000, 30000, 60000, 120000];

const WAIT_VIEW = 10000, WAIT_ACT = 30000, WAIT_NET = 8000, WAIT_BODY = 30000, WAIT_GH = 15000;

/* fn(signal)'s answer, or an error called "timeout" after ms (the request itself is dropped too). */
export function within(ms, fn) {
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let t = 0;
  const late = new Promise((res, rej) => {
    t = setTimeout(() => { const e = new Error('timeout'); e.name = 'timeout'; rej(e); if (ac) ac.abort(); }, ms);
  });
  return Promise.race([Promise.resolve().then(() => fn(ac ? ac.signal : undefined)), late]).finally(() => clearTimeout(t));
}

export class SourceError extends Error {
  constructor(code, message) { super(message || code); this.code = code; this.said = message || ''; }
}

const isTestHost = (loc = location) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname) || /\.(localhost|test)$/.test(loc.hostname);

export function pickKind(loc = location, win = window) {
  const q = new URLSearchParams(loc.search);
  const want = q.get('src');
  if (want === 'mac' || want === 'phone' || want === 'stub') return want;
  if (q.get('stub') === '1' || loc.protocol === 'file:') return 'stub';
  if (win.pywebview) return 'mac';
  if (/github\.io$/.test(loc.hostname)) return 'phone';
  return isTestHost(loc) ? 'wait-mac' : 'phone';   // a local page: the Mac window if pywebview shows up, else the stub
}

export async function resolveKind(loc = location, win = window) {
  const k = pickKind(loc, win);
  if (k !== 'wait-mac') return k;
  if (win.pywebview) return 'mac';
  return new Promise(res => {
    const t = setTimeout(() => res('stub'), 500);
    win.addEventListener('pywebviewready', () => { clearTimeout(t); res('mac'); }, { once: true });
  });
}

/* ---------------- shared bits ---------------- */
function base(kind) {
  const subs = new Set();
  const st = { offline: typeof navigator !== 'undefined' && navigator.onLine === false, stale: false, at: 0, error: null, retryIn: 0 };
  return {
    kind, st, subs,
    onUpdate(fn) { subs.add(fn); return () => subs.delete(fn); },
    emit(view) { st.at = Date.now(); for (const fn of subs) { try { fn(view); } catch (e) { console.error(e); } } },
    status() { return Object.assign({}, st); },
  };
}

/* A view the page can draw: an object with its version and a list of leagues (the window answers {} when it has none). */
const whole = v => !!v && (v.v != null || Array.isArray(v.leagues));

function viewOf(x) {
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch (e) { return null; } }
  if (x && typeof x === 'object' && x.view && typeof x.view === 'object' && !x.leagues) x = x.view;
  return x && typeof x === 'object' ? x : null;
}

/* "Sent … waiting" marks: commands this phone handed to the crew, until the next view shows them handled (2 h at most).
   A time in ms, or {opened: ms} when the phone has no GitHub key: GitHub's page opened, and Create there sends it. */
const sentTime = x => (x && typeof x === 'object' ? x.opened : x) || 0;
export function sentMarks(view) {
  const m = crypt.readJSON(SENT) || {}, now = Date.now();
  for (const k of Object.keys(m)) if (now - sentTime(m[k]) > 2 * 3600e3) delete m[k];
  const items = (view && view.needs_you) || [];
  for (const k of Object.keys(m)) { const i = items.find(x => x.id === k); if (i && i.status && i.status !== 'pending') delete m[k]; }
  return m;
}
export function markSent(id, opened) { if (!id) return; const m = sentMarks(null); m[id] = opened ? { opened: Date.now() } : Date.now(); crypt.writeJSON(SENT, m); }
export function clearSent(id) { const m = sentMarks(null); delete m[id]; crypt.writeJSON(SENT, m); }

const ALLOWED_OPEN = /^https:\/\/(github\.com\/SMarrano24\/|fantasy\.espn\.com\/|(football|hockey|basketball|baseball)\.fantasysports\.yahoo\.com\/|smarrano24\.github\.io\/|claude\.ai\/)/;
/* The crew command of a button that only changes something on this iPhone (the trades' fairness level): it's never sent. */
export const HERE_ONLY = 'only on this iPhone';
export const canOpen = url => ALLOWED_OPEN.test(String(url || ''));

/* Opens a link outside the app, the way a tap on a link does. (window.open(…, 'noopener') always answers null, so it can't
   tell whether it worked; the app itself never leaves its own page.) */
export function openOutside(url) {
  if (!canOpen(url)) return { ok: false, message: 'That link isn’t one the app opens.' };
  const a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return { ok: true, opened: true };
}

export function issuePage(cmd, body, repo = REPO) {
  return `https://github.com/${repo}/issues/new?title=${encodeURIComponent(cmd)}&body=${encodeURIComponent(body || ISSUE_BODY)}`;
}

/* ---------------- mac: the pywebview window ---------------- */
function macSource() {
  const s = base('mac');
  const api = () => (window.pywebview && window.pywebview.api) || null;
  async function ready(ms = 8000) {
    if (api() && api().view) return api();
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new SourceError('error', 'The app’s window didn’t answer. Close it and open it again.')), ms);
      window.addEventListener('pywebviewready', () => { clearTimeout(t); res(api()); }, { once: true });
    });
  }
  s.load = async () => {
    const a = await ready();
    let v = null;
    try { v = viewOf(await within(WAIT_VIEW, () => a.view())); } catch (e) { /* said below */ }
    if (!whole(v)) throw new SourceError('noview', 'Couldn’t read your crew’s last check. Try again, or press Check now to run a new one.');
    s.st.error = null; s.st.stale = false; s.st.at = Date.now();
    return v;
  };
  s.receive = v => { v = viewOf(v); if (whole(v)) { s.st.stale = false; s.st.error = null; s.emit(v); } };
  s.refresh = async () => {
    try {
      s.emit(await s.load());
      return { changed: true };
    } catch (e) { return { changed: false, failed: true, message: 'Couldn’t read the latest from the crew.' }; }
  };
  s.act = async action => {
    const a = await ready();
    const open = isOpenAction(action);
    try {
      return normal(await within(WAIT_ACT, () => (open ? a.act('open', { url: openUrlOf(action) }) : a.act(action.kind, Object.assign({}, action.args, action.mark ? { _mark: action.mark } : {})))));
    } catch (e) {
      if (e && e.name === 'timeout') return { ok: true, pending: true, said: 'No answer yet. It may still go through; check again in a minute.' };
      throw e;
    }
  };
  return s;
}

/* ---------------- phone: the locked data + the ctm1 lock + GitHub ---------------- */
/* Three files on the site (fantasy/out/phone.py): version.json says which copy is there (about 100 bytes), data2.json is
   the data packed small, data1.json the same data unpacked. A check asks for version.json and stops there when this phone
   already has that copy. An older site has only data.json: then that's asked for every time, as before. The site doesn't
   give data.json any more on purpose: v3's page forgets its key when it opens data it doesn't know (phone.py says more). */
const PACKED = 'data2.json', PLAIN = 'data1.json', OLD = 'data.json';
const NOT_OPEN = 'The newest copy of your crew’s data didn’t open. It tries again by itself in a minute.';
const NOT_OPEN_YET = 'Your code is right, but your crew’s data didn’t come in whole. Tap Unlock again in a minute.';
function phoneSource() {
  const s = base('phone');
  let env = null, bits = null, view = null, timer = 0, fails = 0, fast = false, busy = null, plain = false;

  /* Which copies the site has: {data, data2} (their ivs), or null when it doesn't say (an older site, or one that's being
     rebuilt). Throws when the site can't be reached. */
  async function siteHas() {
    const r = await within(WAIT_NET, signal => fetch('version.json?t=' + Date.now(), { cache: 'no-store', signal }));
    if (!r.ok) return null;
    let v = null;
    try { v = await within(WAIT_BODY, () => r.json()); } catch (e) { /* not ours (a sign-in page of some Wi-Fi, say) */ }
    return v && typeof v === 'object' && typeof v.data === 'string' ? v : null;
  }
  const have = has => !!(has && env && view && (has.data === env.iv || has.data2 === env.iv));

  /* The newest data: the packed copy when the site has one and this browser can unpack it, else the plain one. */
  async function newest(has) {
    if (has && typeof has.data2 === 'string' && !plain && crypt.canUnpack()) {
      try { return await fetchEnv(PACKED); } catch (e) { if (e.copy) throw e; /* that file only: the plain one may be fine */ }
    }
    return fetchPlain();
  }
  async function fetchPlain() {
    try { return await fetchEnv(PLAIN); } catch (e) { if (e.message !== 'http 404') throw e; }
    return fetchEnv(OLD);
  }

  /* For when the site didn't even say what it has (no connection, most likely): whatever there is, the copies sw.js kept
     included. Both at once, so a connection that hangs isn't waited for twice. */
  async function anything() {
    const got = await Promise.all((crypt.canUnpack() ? [fetchEnv(PACKED)] : []).concat(fetchPlain()).map(p => p.catch(x => x)));
    const ok = got.find(x => crypt.looksLocked(x));
    if (ok) return ok;
    throw got.find(x => x.copy) || got[got.length - 1];
  }
  async function first() {
    let has;
    try { has = await siteHas(); } catch (e) { return anything(); }
    return newest(has);
  }

  /* Opens what newest() brought. -> {e, v}. When a packed copy doesn't open, the plain one gets a try: at once when the key
     is known to fit (sure), else only when the lock itself said yes. If unpacking is what this browser can't do, the plain
     one is used from now on. */
  async function openNewest(e, b, sure) {
    try { return { e, v: await opened(e, b) }; } catch (x) {
      const lock = !!x && x.message === 'code';
      if (lock && !sure) throw x;
      const p = await fetchPlain();
      if (p.iv === e.iv) throw x;  // it was the plain one
      const r = { e: p, v: await opened(p, b) };
      if (!lock) plain = true;
      return r;
    }
  }

  /* One of the data files. Throws when there's none to be had; when the offline worker (sw.js) answered with its own copy
     instead, the error carries it (e.copy): a copy is not news, but it's better than nothing when the phone kept none. */
  async function fetchEnv(file) {
    const r = await within(WAIT_NET, signal => fetch(file + '?t=' + Date.now(), { cache: 'no-store', signal }));
    if (!r.ok) throw new Error('http ' + r.status);
    const e = await within(WAIT_BODY, () => r.json());
    const ok = crypt.looksLocked(e);
    if (r.headers && r.headers.get('X-From-Cache')) throw Object.assign(new Error('a copy'), { copy: ok ? e : null });
    if (!ok) throw Object.assign(new Error('damaged'), { damaged: true });
    return e;
  }
  const opened = async (e, b) => { const v = viewOf(await crypt.unlock(e, b)); if (!v || +v.v < 4) throw new Error('damaged'); return v; };  // below 4: v3's data, which these pages can't draw
  const savedEnv = () => { const e = crypt.readJSON(ENV); return crypt.looksLocked(e) ? e : null; };
  function keepEnv(e) { try { localStorage.setItem(ENV, JSON.stringify(e)); } catch (x) { /* full or private: sw.js still has a copy */ } }

  s.env = () => env;
  s.bits = () => bits;

  s.load = async () => {
    if (!crypt.hasCrypto()) throw new SourceError('nocrypto', 'Open this link in Safari to unlock it.');
    // the copy this phone kept opens at once; the newest one comes in behind it
    const kept = savedEnv(), kb = kept && crypt.savedBits(kept);
    if (kb) {
      try { view = await opened(kept, kb); env = kept; bits = kb; } catch (e) { view = null; /* a damaged copy: ask the site */ }
      if (view) {
        crypt.remember();
        setTimeout(() => s.refresh(false), 0);
        return view;
      }
    }
    let why = null;
    try { env = await first(); s.st.offline = false; } catch (e) {
      env = e.copy || kept; why = e;
      s.st.offline = navigator.onLine === false;
      if (!env && e.damaged) throw new SourceError('error', NOT_OPEN);
      if (!env) throw new SourceError('unreachable', 'Couldn’t reach your crew’s data. Check your connection, then reopen the app.');
    }
    const had = crypt.savedKey(), b = crypt.savedBits(env);
    if (!b) throw new SourceError('locked', had && had.salt !== env.salt ? 'The code changed. Type the new one.' : '');
    try { const r = await (why ? opened(env, b).then(v => ({ e: env, v })) : openNewest(env, b, true)); env = r.e; view = r.v; } catch (e) {  // the key fits this file's salt, so the file is what's wrong, not the code
      env = null;
      throw new SourceError('error', NOT_OPEN);
    }
    bits = b;
    if (!why) keepEnv(env);
    s.st.stale = !!why;
    s.st.error = why ? 'unreachable' : null;
    crypt.remember();
    schedule(why ? BACKOFF[0] : EVERY);
    return view;
  };

  s.unlockWith = async code => {
    if (!crypt.norm(code)) throw new SourceError('empty', '');
    if (!env) {
      try { env = await first(); } catch (e) {
        env = e.copy || savedEnv();
        if (!env) throw new SourceError('unreachable', 'Still can’t reach your crew’s data. Check your connection and tap Unlock again.');
      }
    }
    let b;
    try { b = await crypt.derive(code, env); const r = await openNewest(env, b); env = r.e; view = r.v; } catch (e) {
      if (e && e.message === 'code') throw new SourceError('badcode', 'That code didn’t work. Capitals, spaces and dashes don’t matter.');
      env = null;  // the code fits, the file is bad: the next try asks for a new one
      throw new SourceError('error', NOT_OPEN_YET);
    }
    bits = b;
    crypt.saveBits(env, b);
    keepEnv(env);
    crypt.remember();
    schedule(EVERY);
    return view;
  };

  s.lock = () => { crypt.lockDevice(env); bits = null; view = null; clearTimeout(timer); };

  function schedule(ms) {
    clearTimeout(timer);
    s.st.retryIn = ms;
    timer = setTimeout(() => s.refresh(false), ms);
  }
  s.fast = on => { fast = !!on; schedule(fast ? FAST : EVERY); };

  s.refresh = async manual => {
    if (busy) { if (manual) { await busy; return s.refresh(true); } return busy; }  // a pull during a background check runs after it
    busy = (async () => {
      try {
        const same = () => {
          fails = 0;
          s.st.offline = false; s.st.stale = false; s.st.error = null;
          return { changed: false, message: navigator.onLine === false ? 'No connection: this is the copy you have.' : 'Up to date: nothing new.' };
        };
        const has = await siteHas();
        if (!bits) return { changed: false, locked: true };  // locked while this was on its way
        if (have(has)) return same();
        const e = await newest(has);
        if (!bits) return { changed: false, locked: true };
        s.st.offline = false;
        if (env && e.iv === env.iv && view) return same();
        const b = crypt.savedBits(e);
        if (!b) { env = e; fails = 0; s.emitLocked('The code changed. Type the new one.'); return { changed: false, locked: true }; }
        let got;
        try { got = await openNewest(e, b, true); } catch (x) { throw Object.assign(new Error('damaged'), { damaged: true }); }
        if (!bits) return { changed: false, locked: true };
        view = got.v; env = got.e; bits = b; keepEnv(env);
        fails = 0;
        s.st.stale = false; s.st.error = null;
        s.emit(view);
        return { changed: true, message: 'Updated' };
      } catch (err) {
        fails += 1;
        s.st.offline = navigator.onLine === false;
        s.st.stale = true; s.st.error = err && err.damaged ? 'damaged' : 'unreachable';
        return { changed: false, failed: true, message: s.st.error === 'damaged' ? NOT_OPEN : s.st.offline ? 'No connection: this is the copy you have.' : 'Couldn’t check: no connection?' };
      } finally {
        schedule(fails ? BACKOFF[Math.min(fails - 1, BACKOFF.length - 1)] : (fast ? FAST : EVERY));
        busy = null;
        s.emitStatus();
      }
    })();
    return busy;
  };

  // locked again (a new code) and status changes: the app listens
  const lockSubs = new Set(), statusSubs = new Set();
  s.onLocked = fn => { lockSubs.add(fn); return () => lockSubs.delete(fn); };
  s.emitLocked = msg => { for (const fn of lockSubs) fn(msg); };
  s.onStatus = fn => { statusSubs.add(fn); return () => statusSubs.delete(fn); };
  s.emitStatus = () => { for (const fn of statusSubs) fn(s.status()); };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && bits) s.refresh(false); });
    window.addEventListener('online', () => { s.st.offline = false; s.emitStatus(); if (bits) s.refresh(false); });
    window.addEventListener('offline', () => { s.st.offline = true; s.emitStatus(); });
  }

  /* GitHub key (Settings): saved encrypted with this device's unlock key. */
  s.gh = {
    state: () => crypt.ghKeyState(env),
    save: async token => {
      if (!env || !bits) return { ok: false, message: 'Unlock the app first.' };
      try { await crypt.saveGhKey(env, bits, token); return { ok: true, message: 'Saved on this iPhone. Taps now go straight to your crew.' }; } catch (e) { return { ok: false, message: e.message }; }
    },
    forget: () => { crypt.forgetGhKey(); return { ok: true, message: 'Your GitHub key is gone from this iPhone.' }; },
    check: async () => {
      const token = await crypt.loadGhKey(env, bits);
      if (!token) return { ok: false, message: 'No GitHub key on this iPhone.' };
      if (isTestHost()) return { ok: true, message: 'Test copy: the key was not sent anywhere.' };
      try {
        const r = await within(WAIT_GH, signal => fetch(`https://api.github.com/repos/${REPO}`, { headers: ghHeaders(token), cache: 'no-store', signal }));
        if (r.ok) return { ok: true, message: 'GitHub knows this key.' };
        return { ok: false, message: ghWhy(r.status, r.headers).replace(/ Nothing was sent\.$/, '') };
      } catch (e) { return { ok: false, message: 'Couldn’t reach GitHub. Check your connection.' }; }
    },
  };

  s.act = async action => {
    if (isOpenAction(action)) return openOutside(openUrlOf(action));
    const cmd = action.cmd;
    if (!cmd || cmd === HERE_ONLY) return { ok: false, message: 'This one can’t be done from the phone. Open the app on your Mac.' };
    const body = (action.args && action.args.body) || action.body || ISSUE_BODY;
    const mark = markId(action);
    const token = bits ? await crypt.loadGhKey(env, bits) : null;
    if (isTestHost()) {  // a test copy never writes to GitHub
      markSent(mark);
      return { ok: true, test: true, message: `Test copy: would send “${cmd}” to your crew.` };
    }
    if (!token) {
      const r = openOutside(issuePage(cmd, body));
      if (r.ok) markSent(mark, true);  // nothing is sent until Create is tapped there
      return r.ok ? { ok: true, opened: true, message: 'Not sent yet: tap Create on GitHub.' } : r;
    }
    const offline = navigator.onLine === false;
    try {
      const r = await within(WAIT_GH, signal => fetch(`https://api.github.com/repos/${REPO}/issues`, {
        method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders(token)),
        body: JSON.stringify({ title: cmd, body }), signal,
      }));
      if (r.status === 201) {
        markSent(mark);
        return { ok: true, sent: true, message: 'Sent to your crew. It runs in about a minute.' };
      }
      return { ok: false, message: ghWhy(r.status, r.headers) };
    } catch (e) {  // the request may have arrived even though its answer didn't
      return { ok: false, message: offline ? 'No connection. Nothing was sent.' : 'Couldn’t tell if that was sent. Wait a minute, then check before trying again.' };
    }
  };
  return s;
}

const ghHeaders = token => ({ Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
/* Why GitHub said no, in words. headers: its answer's headers (it says there when it's only busy). */
export function ghWhy(status, headers) {
  const head = k => (headers && headers.get ? headers.get(k) : null);
  if (status === 429 || (status === 403 && (head('retry-after') || head('x-ratelimit-remaining') === '0'))) return 'GitHub is busy right now. Try again in a few minutes. Nothing was sent.';
  if (status >= 500) return 'GitHub is having trouble right now. Try again in a few minutes.';
  if (status === 401) return 'GitHub didn’t accept your key (it may have run out). Paste a new one in Settings. Nothing was sent.';
  if (status === 403) return 'Your GitHub key isn’t allowed to make issues. Give it Issues: Read and write. Nothing was sent.';
  if (status === 404) return 'Your GitHub key can’t see the crew’s repo. Give it access to claude-fantasy. Nothing was sent.';
  if (status === 410 || status === 422) return 'GitHub refused the issue. Nothing was sent.';
  return `GitHub answered ${status}. Nothing was sent.`;
}

/* ---------------- stub: the sample view, for tests and screenshots ---------------- */
function stubSource() {
  const s = base('stub');
  const q = new URLSearchParams(location.search);
  const failMode = q.get('fail');
  let n = 0, view = null;
  s.load = async () => {
    const file = q.get('view') && /^[\w-]+$/.test(q.get('view')) ? `stub/${q.get('view')}.json` : 'stub/view.json';
    if (q.get('slow')) await wait(+q.get('slow') || 2000);
    if (q.get('broken')) throw new SourceError('error', 'The sample view didn’t load (on purpose: ?broken=1).');
    try {
      const r = await fetch(file, { cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      view = viewOf(await r.json());
    } catch (e) {
      view = MINIMAL;
    }
    const tick = +q.get('tick');
    if (tick > 0) setInterval(() => { view = Object.assign({}, view, { built: new Date().toISOString() }); s.emit(view); }, tick * 1000);
    return view;
  };
  s.refresh = async () => { await wait(600); return { changed: false, message: 'Up to date: nothing new (sample).' }; };
  s.act = async action => {
    await wait(600);
    n += 1;
    if (failMode === '1' || (failMode === 'half' && n % 2)) return { ok: false, message: 'Sample: pretend failure. Nothing changed.' };
    if (isOpenAction(action)) return { ok: true, opened: true, message: 'Sample: would open ' + openUrlOf(action) };
    return { ok: true, message: action.done_text ? '' : 'Sample: done.', done_text: action.done_text };
  };
  s.receive = v => { v = viewOf(v); if (v) s.emit(v); };
  return s;
}

const MINIMAL = { v: 4, version: 'v4.0', built: null, ran: null, next_run: null, where: 'mac',
  fresh: { minutes: 0, level: 'fresh', text: 'Sample data' }, crew: { state: 'idle', text: '' }, alerts: [],
  needs_you: [], did: [], plan: null, recap: null, leagues: [], trades: { fairness: 'slight', levels: [], by_league: {}, ai: [], picker: {} },
  office: {}, settings: {}, help: {} };

/* ---------------- helpers ---------------- */
const wait = ms => new Promise(r => setTimeout(r, ms));
export const isOpenAction = a => !!a && (a.kind === 'open' || a.kind === 'open_url' || (!!(a.args && a.args.url) && !a.cmd && /^open/.test(a.kind || '')));
export const openUrlOf = a => (a.args && (a.args.url || a.args.open_url)) || a.url || '';
function normal(r) {
  if (r === undefined || r === null) return { ok: true };
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch (e) { return { ok: !/^error/i.test(r), message: r }; } }
  return r;
}

export function makeSource(kind) {
  if (kind === 'mac') return macSource();
  if (kind === 'phone') return phoneSource();
  return stubSource();
}
