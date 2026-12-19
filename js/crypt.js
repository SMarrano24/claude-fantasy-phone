/* The phone's lock ("ctm1") and the keys this device keeps. Ported EXACTLY from v3's phone/app.js so Sam's phone keeps
   working with no new setup: same envelope, same key storage, same Home Screen link.

   The data is locked on the Mac or by the cloud crew (fantasy/out/phone.py, was fantasy/phone.py): PBKDF2-SHA256
   (env.rounds, 600,000) turns the code into 64 bytes: the first 32 are the AES-256-CBC key, the last 32 the HMAC-SHA256
   key. The HMAC over "ctm1:<rounds>:" + salt + iv + ct is checked BEFORE anything is decrypted. Envelope:
     {app:'claude-fantasy-phone', v:1, kdf:'PBKDF2-SHA256', rounds, salt, iv, ct, mac}   (base64)
   data2.json on the site is the same lock round a gzipped copy (packed BEFORE it's locked), so what comes out of the lock may start
   with gzip's mark; unlock() unpacks it. Nothing outside the lock says which it is, so nothing outside can lie about it.
   The code is normalised: lowercase letters and digits only (spaces, dashes and capitals don't matter).

   What this device keeps (names must not change: existing phones depend on them):
     cf-key     {salt, rounds, bits}  the derived key (never the code) for the current salt
     cf-locked  salt                  "Lock this iPhone": outranks the Home Screen link for that salt
     #k=<key>&s=<salt>&r=<rounds>     the Home Screen link (base64url). Read once at load and stripped from the address
                                      at once; the part after # is never sent to any server.
     cf-gh      {v, salt, iv, ct}     NEW in v4: Sam's own limited GitHub key, encrypted with a key made from the unlock
                                      key (AES-GCM). It only opens with the same unlock key; a new phone code means
                                      pasting it again. It never leaves this device except to api.github.com. */

let TE = null, TD = null;  // made on first use (so tests can import this file where TextEncoder is missing)
const te = { encode: s => (TE || (TE = new TextEncoder())).encode(s) };
const td = { decode: b => (TD || (TD = new TextDecoder())).decode(b) };
export const KEY = 'cf-key', LOCKED = 'cf-locked', GH = 'cf-gh';

export function readJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
export function writeJSON(k, v) {
  try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ }
}

export const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const b64e = u => btoa(String.fromCharCode.apply(null, u));
export function cat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const norm = c => (c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const toUrl64 = s => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromUrl64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); return s + '='.repeat((4 - s.length % 4) % 4); };

/* A locked file (data2.json, data1.json) that has every part. Anything else is a bad download, never "the code changed". */
export const looksLocked = e => !!e && typeof e === 'object' && ['salt', 'iv', 'ct', 'mac'].every(k => typeof e[k] === 'string' && !!e[k]) && +e.rounds > 0;

/* Can this browser unpack data2.json? (Safari 16.4 and newer.) Without it the plain data1.json is used. */
export const canUnpack = () => typeof DecompressionStream === 'function' && typeof Response === 'function' && typeof Blob === 'function';

async function unpack(bytes) {
  if (!canUnpack()) throw new Error('packed');
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export const hasCrypto = () => !!(typeof crypto !== 'undefined' && crypto.subtle);

export async function derive(code, env) {
  const base = await crypto.subtle.importKey('raw', te.encode(norm(code)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(env.salt), iterations: env.rounds }, base, 512));
}

/* What's inside a locked file. Throws Error('code') when the lock itself says no (a wrong code or a changed file). */
export async function unlock(env, bits) {
  const salt = b64d(env.salt), iv = b64d(env.iv), ct = b64d(env.ct);
  const mk = await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('HMAC', mk, b64d(env.mac), cat(te.encode(`ctm1:${env.rounds}:`), salt, iv, ct))) throw new Error('code');
  const ek = await crypto.subtle.importKey('raw', bits.slice(0, 32), { name: 'AES-CBC' }, false, ['decrypt']);
  const raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, ek, ct));
  return JSON.parse(td.decode(raw[0] === 0x1f && raw[1] === 0x8b ? await unpack(raw) : raw));
}

/* ---------------- remembering the key on this iPhone ----------------
   iOS gives a Home Screen app its own storage, separate from Safari's, so a code typed in Safari isn't known there.
   So once the page is unlocked in Safari, its Home Screen link carries the key after "#": the icon opens unlocked. */
const HAS_WINDOW = typeof window !== 'undefined' && typeof location !== 'undefined';
export const STANDALONE = HAS_WINDOW && (navigator.standalone === true ||
  !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches));

export const LINK = (() => {  // #k=<key>&s=<salt>&r=<rounds> from the Home Screen link
  if (!HAS_WINDOW) return null;
  const q = new URLSearchParams(location.hash.slice(1));
  if (!q.get('k') || !q.get('s')) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return { bits: fromUrl64(q.get('k')), salt: fromUrl64(q.get('s')), rounds: +q.get('r') || 600000 };
})();

const okKey = k => { try { return !!k.salt && typeof k.salt === 'string' && b64d(k.bits).length === 64; } catch (e) { return false; } };

/* The saved key, or null. One that isn't whole (an old bug, a half-written save) is thrown away: the code is asked for again. */
export function savedKey() {
  const k = readJSON(KEY);
  if (k == null || okKey(k)) return k;
  writeJSON(KEY, null);
  return null;
}

export function savedBits(env) {
  const fits = k => k && k.salt === env.salt && +k.rounds === +env.rounds;
  const k = savedKey();
  if (fits(k)) return b64d(k.bits);
  if (fits(LINK) && okKey(LINK) && readJSON(LOCKED) !== env.salt) { writeJSON(KEY, LINK); return b64d(LINK.bits); }
  return null;
}

export function saveBits(env, bits) {
  writeJSON(KEY, { salt: env.salt, rounds: env.rounds, bits: b64e(bits) });
}

/* Safari reads the Home Screen settings (the manifest) once, when the page loads, so the link is chosen right at
   startup: with the key if this Safari already knows it, otherwise the plain one (the page reloads once after the code
   is typed, see remember()). Returns true when the keyed link was used. Call once, as early as possible. */
let KEYED = false;
export function installManifest(opts = {}) {
  if (!HAS_WINDOW || document.querySelector('link[rel="manifest"]')) return KEYED;
  const k = savedKey(), base = location.href.replace(/[?#].*$/, '');
  let href = 'manifest.webmanifest';
  if (k && !STANDALONE && !opts.plain) {
    const bg = opts.color || '#050918';
    href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify({
      id: base, name: 'Claude Fantasy', short_name: 'Fantasy', description: 'Sam’s fantasy crew: today, lineups, trades and the front office',
      start_url: `${base}#k=${toUrl64(k.bits)}&s=${toUrl64(k.salt)}&r=${k.rounds}`, scope: base, display: 'standalone',
      background_color: bg, theme_color: bg,
      icons: [{ src: base + 'icons/icon-180.png', sizes: '180x180', type: 'image/png' },
        { src: base + 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }));
  }
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = href;
  document.head.appendChild(link);
  KEYED = href !== 'manifest.webmanifest';
  return KEYED;
}

/* After a good unlock: clear "Lock this iPhone", ask the browser to keep the storage, and (in Safari, the first time)
   reload once so Add to Home Screen picks up the keyed link. */
export function remember() {
  writeJSON(LOCKED, null);
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* older iOS */ }
  if (!STANDALONE && !KEYED && savedKey()) { setTimeout(() => location.reload(), 400); return true; }
  return false;
}

/* "Lock this iPhone": forget the key; the Home Screen link no longer opens it for this salt. */
export function lockDevice(env) {
  writeJSON(KEY, null);
  if (env && env.salt) writeJSON(LOCKED, env.salt);
}

/* ---------------- Sam's GitHub key (v4: phone taps go straight to GitHub's API) ---------------- */
async function ghKey(bits) {
  const mk = await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const raw = new Uint8Array(await crypto.subtle.sign('HMAC', mk, te.encode('cf-github-key-v1')));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/* GitHub's fine-grained keys start github_pat_, classic ones ghp_. Anything else is refused (nothing is stored). */
export const looksLikeGhKey = t => /^(github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,})$/.test(String(t || '').trim());

export async function saveGhKey(env, bits, token) {
  token = String(token || '').trim();
  if (!looksLikeGhKey(token)) throw new Error('That doesn’t look like a GitHub key. It starts with github_pat_.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await ghKey(bits), te.encode(token)));
  writeJSON(GH, { v: 1, salt: env.salt, iv: b64e(iv), ct: b64e(ct), at: Date.now() });
  return true;
}

export async function loadGhKey(env, bits) {
  const s = readJSON(GH);
  if (!s || !env || !bits || s.salt !== env.salt) return null;
  try {
    return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(s.iv) }, await ghKey(bits), b64d(s.ct)));
  } catch (e) { return null; }
}

export const ghKeyState = env => {
  const s = readJSON(GH);
  if (!s) return 'none';
  return env && s.salt !== env.salt ? 'stale' : 'saved';  // stale: made with an old phone code, paste it again
};
export const forgetGhKey = () => writeJSON(GH, null);
