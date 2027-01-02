/* Claude Fantasy works offline (the phone). Every file is fetched fresh when there's a connection, and the last good copy
   is kept for when there isn't: on a network error AND when the site answers with an error (a 404 or 5xx while GitHub
   Pages rebuilds), the cached copy is served. The data stays locked (ctm1) in the cache too. The app's own files are
   cached at install, so the shell opens with no connection at all.
   A shell file waits at most 4 s for the site when there's a copy to show instead, and is always asked for again (never the
   browser's own older copy), so one update can't mix with the next. data2.json is different: the page wants to know
   whether it's news, so a copy is only given when the site can't be reached, marked X-From-Cache (source.js reads it).
   So are data1.json (the same data, not packed) and data.json (an older site's). version.json (which copy the site has) is
   never kept here: an old answer would tell the page it's up to date when it isn't.
   Only caches named claude-fantasy-* are ever deleted: Claude Trade's mirror and PowerStats live on the same site. */
const CACHE = 'claude-fantasy-v4-6';   // bump on every change to the shell files (SHELL matches publish.json: tests/v4/web/publish_test.py)
const SHELL = ['./', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/base.css', 'css/components.css', 'css/places.css',
  'js/app.js', 'js/source.js', 'js/crypt.js',
  'js/ui/index.js', 'js/ui/h.js', 'js/ui/icons.js', 'js/ui/button.js', 'js/ui/action.js', 'js/ui/card.js', 'js/ui/tabs.js',
  'js/ui/switch.js', 'js/ui/dialog.js', 'js/ui/confirm.js', 'js/ui/toast.js', 'js/ui/states.js', 'js/ui/league.js',
  'js/ui/theme.js', 'js/ui/theme-boot.js', 'js/ui/morph.js', 'js/ui/fmt.js', 'js/ui/lock.js', 'js/ui/device.js',
  'js/ui/boot-guard.js', 'js/ui/gestures.js', 'js/ui/details.js',
  'js/places/today.js', 'js/places/team.js', 'js/places/trades.js', 'js/places/office.js', 'js/places/settings.js',
  'icons/icon-180.png', 'icons/icon-512.png'];
const WAIT = 4000;
const keyOf = url => url.replace(/[?#].*$/, '');   // data2.json?t=123 and data2.json are one copy

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  // one missing file must not stop the rest (a place not built yet, say)
  await Promise.all(SHELL.map(async p => {
    try { const r = await fetch(p, { cache: 'no-cache' }); if (r.ok) await c.put(keyOf(new URL(p, self.registration.scope).href), r); } catch (err) { /* next time */ }
  }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('claude-fantasy-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin || /\/version\.json$/.test(keyOf(req.url))) return;
  e.respondWith((async () => {
    const key = keyOf(req.url), data = /\/data[12]?\.json$/.test(key);
    const copy = async () => {
      const hit = await caches.match(key) || (req.mode === 'navigate' ? await caches.match(keyOf(new URL('./', self.registration.scope).href)) : null);
      return hit && data ? marked(hit) : hit;
    };
    let kept = null;
    const net = (async () => {
      const res = await fetch(req.mode === 'navigate' || data ? req : new Request(req, { cache: 'no-cache' }));
      if (res.ok) { const c = res.clone(); kept = caches.open(CACHE).then(x => x.put(key, c)).catch(() => {}); }  // no room: shown all the same
      return res;
    })();
    e.waitUntil(net.then(() => kept, () => {}));  // a slow file still gets in for next time
    try {
      const late = data ? null : new Promise(r => setTimeout(r, WAIT));  // the page has its own limit for the data
      const first = late ? await Promise.race([net, late]) : await net;
      const res = first || await copy() || await net;
      if (res.ok) return res;
      return await copy() || res;
    } catch (err) {
      const hit = await copy();
      if (hit) return hit;
      throw err;
    }
  })());
});

async function marked(hit) {
  const hd = new Headers(hit.headers);
  hd.set('X-From-Cache', '1');
  return new Response(await hit.blob(), { status: 200, headers: hd });
}

/* Notifications from the crew (fantasy/out/push.py): show every one (iOS needs it: userVisibleOnly), and open the
   right screen when it's tapped. */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Claude Fantasy', {
    body: d.body || '', tag: d.tag || undefined, data: { url: d.url || './' }, icon: 'icons/icon-180.png', badge: 'icons/icon-180.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data || {}).url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    for (const w of await clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      if ('focus' in w) {
        await w.focus();
        return 'navigate' in w ? w.navigate(url) : undefined;
      }
    }
    return clients.openWindow(url);
  })());
});
