/* Runs first in <head> (a classic script: the page's CSP allows no inline script) and makes sure the app really opens.
   The app is about twenty small files; when one of them doesn't arrive, the browser runs none of it and the page would
   say "Loading your crew…" for ever. So:
     - a script that fails to load, or no sign of the app after a while, loads the page again (after ½, 2 and 5 s);
     - after three tries it stops and says so in words, with a Try again button;
     - a style file that fails is asked for again by itself (the page stays).
   app.js calls CF_BOOT.begin() when its code runs (a slow answer with the data is app.js's business from then on),
   CF_BOOT.ok() once something real is on screen (after that the guard never does anything again) and CF_BOOT.fail()
   when starting threw an error. The tries are counted in sessionStorage, or in the address (?boot=2) when that's blocked. */
(function () {
  var WAITS = [500, 2000, 5000], SLOW = [8000, 12000, 20000, 20000], KEY = 'cf-boot', PARAM = /([?&])boot=(\d+)&?/;
  var over = false, going = false, slow = 0;

  function inAddress() { var m = PARAM.exec(location.search); return m ? +m[2] : 0; }
  function tries() {
    var n = 0;
    try { n = +sessionStorage.getItem(KEY) || 0; } catch (e) { /* storage blocked: the address has it */ }
    return Math.max(n, inAddress());
  }
  function address(n) {  // this page's address with the count in it (0: without)
    var q = location.search.replace(PARAM, '$1').replace(/[?&]$/, '');
    if (n) q += (q ? '&' : '?') + 'boot=' + n;
    return location.pathname + q + location.hash;
  }
  function forget() {
    try { sessionStorage.removeItem(KEY); } catch (e) { /* nothing kept */ }
    if (inAddress()) history.replaceState(null, '', address(0));
  }
  function again(n) {
    var kept = false;
    try { sessionStorage.setItem(KEY, String(n)); kept = sessionStorage.getItem(KEY) === String(n); } catch (e) { /* blocked */ }
    if (kept) location.reload(); else location.replace(address(n));
  }

  function fail() {
    if (over || going || document.documentElement.getAttribute('data-ready') === '1') return;
    going = true;
    clearTimeout(slow);
    var n = tries();
    if (n < WAITS.length) { setTimeout(function () { if (!over) again(n + 1); }, WAITS[n]); return; }
    if (document.getElementById('main')) giveUp(); else document.addEventListener('DOMContentLoaded', giveUp);
  }

  function giveUp() {
    var main = document.getElementById('main');
    if (over || !main) return;
    forget();
    var make = function (tag, cls, text) { var n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
    var box = make('div', 'error-box', ''), inside = make('div', 'error-main', '');
    box.setAttribute('role', 'alert');
    inside.appendChild(make('h1', 'error-title', 'The app didn’t finish opening.'));
    inside.appendChild(make('p', 'error-text', 'Some of its files didn’t arrive. Check your connection, then try again.'));
    var b = make('button', 'btn btn-primary', 'Try again');
    b.type = 'button';
    b.addEventListener('click', function () { location.reload(); });
    inside.appendChild(b);
    box.appendChild(inside);
    while (main.firstChild) main.removeChild(main.firstChild);
    main.appendChild(box);
  }

  window.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || over) return;
    if (t.tagName === 'SCRIPT') fail();
    else if (t.tagName === 'LINK' && t.rel === 'stylesheet') {
      var n = (+t.getAttribute('data-try') || 0) + 1;
      if (n > WAITS.length) return;
      setTimeout(function () {
        var l = t.cloneNode(false);
        l.setAttribute('data-try', n);
        l.href = t.href.replace(/[?].*$/, '') + '?r=' + n;
        t.parentNode.replaceChild(l, t);
      }, WAITS[n - 1]);
    }
  }, true);

  slow = setTimeout(fail, SLOW[Math.min(tries(), SLOW.length - 1)]);
  window.CF_BOOT = {
    begin: function () { clearTimeout(slow); },
    ok: function () { if (over) return; over = true; clearTimeout(slow); forget(); },
    fail: fail,
  };
})();
